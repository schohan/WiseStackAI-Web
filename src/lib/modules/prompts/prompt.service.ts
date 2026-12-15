import { type Db, type Filter, ObjectId } from "mongodb";
import { createAuditEntry } from "../audit/audit.helper";
import { AuditLogRepository } from "../audit/audit.repository";
import { MEMBERSHIP_STATUS } from "../membership/membership.schema";
import { PromptTemplateRepository } from "./prompt.repository";
import { PROJECTS_COLLECTION } from "../projects/project.schema";
import { BENCHMARKS_COLLECTION } from "../../features/benchmarks/workflows/runs/benchmark.schema";
import { findAccessibleProject } from "../projects/project-access";
import { renderPromptTemplate } from "../../prompt-template-render";
import {
  duplicatePromptName,
  isDuplicateKeyError,
  PROMPT_BODY_MAX,
  PROMPT_DESCRIPTION_MAX,
  PROMPT_DUPLICATE_MAX_ATTEMPT,
  PROMPT_LIST_MAX,
  PROMPT_NAME_MAX,
  PromptForbiddenError,
  PromptPinnedError,
  PromptVersionNotFoundError,
  PromptNameConflictError,
  PromptNotFoundError,
  PromptValidationError,
  type CreatePromptTemplateInput,
  type ListPromptTemplatesQuery,
  type PromptActor,
  type PromptTemplateDocument,
  type UpdatePromptTemplateInput,
} from "./prompt.schema";

const ACTIVE_MEMBERSHIP = {
  $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }],
};

interface MembershipRow {
  userId: ObjectId;
  teamId?: ObjectId | null;
  roleId: ObjectId;
}

function projectIdOrThrow(raw: string | null | undefined): ObjectId {
  if (!raw || !ObjectId.isValid(raw)) throw new PromptValidationError("projectId is required");
  return new ObjectId(raw);
}

export interface PromptTemplateView {
  id: string;
  name: string;
  body: string;
  description: string | null;
  projectId: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  /** Current version number. */
  version: number;
  /** Version history, newest first. Bodies are fetched per version. */
  versions: Array<{ version: number; createdAt: string }>;
}

/** One version's text, used to pin a prompt and to snapshot it onto runs. */
export interface PromptVersionView {
  templateId: string;
  /** Project the prompt belongs to. */
  projectId: string;
  name: string;
  version: number;
  body: string;
  currentVersion: number;
}

export interface PromptPinnedProject {
  id: string;
  name: string;
  version: number;
}

export interface PromptTemplateListResult {
  items: PromptTemplateView[];
  total: number;
}

export interface PromptRunBinding {
  promptTemplateId?: ObjectId;
  promptTemplateEdited?: boolean;
  /** Version the run's text came from. */
  promptTemplateVersion?: number;
  /** Slot values used to render the template, when it has slots. */
  promptVariables?: Record<string, string>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeText(value: string | null | undefined, max: number, label: string, required: boolean): string | null {
  const trimmed = (value ?? "").replace(/\r\n/g, "\n").trim();
  if (!trimmed) {
    if (required) throw new PromptValidationError(`${label} is required`);
    return null;
  }
  if (trimmed.length > max) {
    throw new PromptValidationError(`${label} must be at most ${max} characters`);
  }
  return trimmed;
}

function normalizeName(value: string): string {
  const name = normalizeText(value, PROMPT_NAME_MAX, "Name", true);
  return name ?? "";
}

function normalizeBody(value: string): string {
  const body = normalizeText(value, PROMPT_BODY_MAX, "Prompt", true);
  return body ?? "";
}

function normalizeDescription(value: string | null | undefined): string | null {
  const raw = (value ?? "").replace(/[\r\n]+/g, " ").trim();
  if (!raw) return null;
  if (raw.length > PROMPT_DESCRIPTION_MAX) {
    throw new PromptValidationError(`Description must be at most ${PROMPT_DESCRIPTION_MAX} characters`);
  }
  return raw;
}

export class PromptTemplateService {
  private repo: PromptTemplateRepository;
  private audit: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
    private deps?: {
      loadMemberships?: (userId: ObjectId) => Promise<MembershipRow[]>;
    },
  ) {
    this.repo = new PromptTemplateRepository(db, orgId);
    this.audit = new AuditLogRepository(db);
  }

  async list(query: ListPromptTemplatesQuery, actor: PromptActor): Promise<PromptTemplateListResult> {
    const projectId = await this.requireProject(query.projectId, actor);
    const writeBanned = await this.writeBanned(actor);
    const limit = Math.min(PROMPT_LIST_MAX, Math.max(1, query.limit ?? PROMPT_LIST_MAX));
    const offset = Math.max(0, query.offset ?? 0);
    const page = await this.repo.findPage(this.listFilter(projectId, query, actor), offset, limit);
    return {
      items: page.items.map((doc) => this.toView(doc, actor, writeBanned)),
      total: page.total,
    };
  }

  async get(id: ObjectId, actor: PromptActor): Promise<PromptTemplateView> {
    const doc = await this.requireReadable(id, actor);
    return this.toView(doc, actor, await this.writeBanned(actor));
  }

  async create(input: CreatePromptTemplateInput, actor: PromptActor): Promise<PromptTemplateView> {
    await this.assertCanWrite(actor);
    const projectId = await this.requireProject(input.projectId, actor);
    const fields = this.normalizeFields(input);
    const now = new Date();
    let doc: PromptTemplateDocument;
    try {
      doc = await this.repo.insert({
        organizationId: this.orgId,
        projectId,
        name: fields.name,
        body: fields.body,
        version: 1,
        versions: [{ version: 1, body: fields.body, createdBy: actor.userId, createdAt: now }],
        description: fields.description,
        createdBy: actor.userId,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) throw new PromptNameConflictError(fields.name);
      throw err;
    }
    await this.auditChange(actor, "prompt.create", doc._id, null, this.auditShape(doc));
    return this.toView(doc, actor, false);
  }

  async update(
    id: ObjectId,
    input: UpdatePromptTemplateInput,
    actor: PromptActor,
  ): Promise<PromptTemplateView> {
    await this.assertCanWrite(actor);
    const existing = await this.requireReadable(id, actor);
    if (!this.canEditDoc(existing, actor, false)) throw new PromptForbiddenError();
    const fields = this.normalizeFields(input);
    let doc: PromptTemplateDocument | null;
    try {
      const meta = { name: fields.name, description: fields.description };
      doc =
        fields.body === existing.body
          ? await this.repo.update(id, meta)
          : await this.repo.appendVersion(id, meta, {
              version: (existing.version ?? 1) + 1,
              body: fields.body,
              createdBy: actor.userId,
              createdAt: new Date(),
            });
    } catch (err) {
      if (isDuplicateKeyError(err)) throw new PromptNameConflictError(fields.name);
      throw err;
    }
    if (!doc) throw new PromptNotFoundError();
    await this.auditChange(actor, "prompt.update", doc._id, this.auditShape(existing), this.auditShape(doc));
    return this.toView(doc, actor, false);
  }

  async delete(id: ObjectId, actor: PromptActor): Promise<void> {
    await this.assertCanWrite(actor);
    const existing = await this.requireReadable(id, actor);
    if (!this.canEditDoc(existing, actor, false)) throw new PromptForbiddenError();
    const [defaults, benchmarks] = await Promise.all([
      this.db.collection(PROJECTS_COLLECTION).countDocuments({ organizationId: this.orgId, "pinnedPrompt.templateId": id }),
      // Benchmarks that still run it. Each past run keeps its own copy of the text.
      this.db.collection(BENCHMARKS_COLLECTION).countDocuments({
        organizationId: this.orgId,
        "promptChoice.templateId": id.toString(),
        kind: { $ne: "run" },
        status: { $ne: "archived" },
      }),
    ]);
    if (defaults > 0 || benchmarks > 0) throw new PromptPinnedError({ defaults, benchmarks });
    const removed = await this.repo.delete(id);
    if (!removed) throw new PromptNotFoundError();
    await this.auditChange(actor, "prompt.delete", id, this.auditShape(existing), null);
  }

  /** Copy a prompt within its project. */
  async duplicate(id: ObjectId, actor: PromptActor): Promise<PromptTemplateView> {
    await this.assertCanWrite(actor);
    const source = await this.requireReadable(id, actor);
    let lastName = duplicatePromptName(source.name, 1);
    for (let attempt = 1; attempt <= PROMPT_DUPLICATE_MAX_ATTEMPT; attempt++) {
      lastName = duplicatePromptName(source.name, attempt);
      const now = new Date();
      try {
        const doc = await this.repo.insert({
          organizationId: this.orgId,
          projectId: source.projectId,
          name: lastName,
          body: source.body,
          version: 1,
          versions: [{ version: 1, body: source.body, createdBy: actor.userId, createdAt: now }],
          description: source.description,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now,
        });
        await this.auditChange(actor, "prompt.create", doc._id, null, this.auditShape(doc));
        return this.toView(doc, actor, false);
      } catch (err) {
        if (!isDuplicateKeyError(err)) throw err;
      }
    }
    throw new PromptNameConflictError(lastName);
  }

  /**
   * Bind a run to a saved prompt. An omitted id leaves the run unchanged.
   * A present id the caller cannot read throws before the run is created.
   */
  async resolveForRun(
    templateId: string | undefined,
    promptText: string,
    actor: PromptActor,
    options: { version?: number; variables?: Record<string, string>; projectId?: string } = {},
  ): Promise<PromptRunBinding> {
    if (templateId == null || templateId.trim() === "") return {};
    if (!ObjectId.isValid(templateId)) throw new PromptNotFoundError();
    const doc = await this.requireReadable(new ObjectId(templateId), actor);
    // A run may only use a prompt from its own project.
    if (options.projectId && doc.projectId.toString() !== options.projectId) throw new PromptNotFoundError();
    const version = options.version ?? doc.version ?? 1;
    const body = this.versionBody(doc, version);
    const variables = options.variables && Object.keys(options.variables).length > 0 ? options.variables : undefined;
    const expected = variables ? renderPromptTemplate(body, variables) : body;
    return {
      promptTemplateId: doc._id,
      promptTemplateEdited: promptText.trim() !== expected.trim(),
      promptTemplateVersion: version,
      ...(variables ? { promptVariables: variables } : {}),
    };
  }

  /** One version's text for a reader. */
  async getVersion(id: ObjectId, version: number, actor: PromptActor): Promise<PromptVersionView> {
    const doc = await this.requireReadable(id, actor);
    return this.versionView(doc, version);
  }

  /** One version's text for server-side runs, which act on behalf of an already authorized request. */
  async findVersionForRun(id: ObjectId, version: number): Promise<PromptVersionView | null> {
    const doc = await this.repo.findById(id);
    if (!doc) return null;
    try {
      return this.versionView(doc, version);
    } catch {
      return null;
    }
  }

  /** Projects in this org that pin the prompt. */
  async pinnedBy(id: ObjectId, actor: PromptActor): Promise<PromptPinnedProject[]> {
    await this.requireReadable(id, actor);
    const rows = await this.db
      .collection(PROJECTS_COLLECTION)
      .find({ organizationId: this.orgId, "pinnedPrompt.templateId": id })
      .project<{ _id: ObjectId; name: string; pinnedPrompt: { version: number } }>({ name: 1, pinnedPrompt: 1 })
      .toArray();
    return rows.map((row) => ({ id: row._id.toString(), name: row.name, version: row.pinnedPrompt.version }));
  }

  private versionBody(doc: PromptTemplateDocument, version: number): string {
    if (version === (doc.version ?? 1)) return doc.body;
    const match = doc.versions?.find((entry) => entry.version === version);
    if (!match) throw new PromptVersionNotFoundError(version);
    return match.body;
  }

  private versionView(doc: PromptTemplateDocument, version: number): PromptVersionView {
    return {
      templateId: doc._id.toString(),
      projectId: doc.projectId.toString(),
      name: doc.name,
      version,
      body: this.versionBody(doc, version),
      currentVersion: doc.version ?? 1,
    };
  }

  async provenanceLine(
    templateId: ObjectId | null | undefined,
    edited: boolean,
    actor: PromptActor,
  ): Promise<string | null> {
    if (!templateId) return null;
    const doc = await this.repo.findById(templateId);
    if (!doc) return "From a deleted prompt";
    if (!(await this.canReadDoc(doc, actor))) return "From a prompt you can't access";
    return edited ? `Edited from ${doc.name}` : `From ${doc.name}`;
  }

  async isViewerWriteBanned(actor: PromptActor): Promise<boolean> {
    if (actor.canManageOrg) return false;
    const memberships = await this.membershipsFor(actor.userId);
    return this.hasOrgViewer(memberships);
  }

  private async requireReadable(id: ObjectId, actor: PromptActor): Promise<PromptTemplateDocument> {
    const doc = await this.repo.findById(id);
    if (!doc || !(await this.canReadDoc(doc, actor))) throw new PromptNotFoundError();
    return doc;
  }

  /** A prompt is readable by everyone who can open its project. */
  private async canReadDoc(doc: PromptTemplateDocument, actor: PromptActor): Promise<boolean> {
    if (!doc.projectId) return false;
    return (await findAccessibleProject(this.db, this.orgId, actor.userId, doc.projectId)) !== null;
  }

  private async requireProject(raw: string | null | undefined, actor: PromptActor): Promise<ObjectId> {
    const projectId = projectIdOrThrow(raw);
    const project = await findAccessibleProject(this.db, this.orgId, actor.userId, projectId);
    if (!project) throw new PromptNotFoundError();
    return projectId;
  }

  private canEditDoc(doc: PromptTemplateDocument, actor: PromptActor, writeBanned: boolean): boolean {
    if (writeBanned) return false;
    if (actor.canManageOrg) return true;
    return doc.createdBy.equals(actor.userId);
  }

  private listFilter(
    projectId: ObjectId,
    query: ListPromptTemplatesQuery,
    actor: PromptActor,
  ): Filter<PromptTemplateDocument> {
    const filter: Filter<PromptTemplateDocument> = { projectId };
    if (query.mine) filter.createdBy = actor.userId;
    const q = query.q?.trim();
    if (q) {
      const pattern = escapeRegex(q);
      filter.$or = [
        { name: { $regex: pattern, $options: "i" } },
        { body: { $regex: pattern, $options: "i" } },
      ];
    }
    return filter;
  }

  private normalizeFields(input: { name: string; body: string; description?: string | null }): {
    name: string;
    body: string;
    description: string | null;
  } {
    return {
      name: normalizeName(input.name),
      body: normalizeBody(input.body),
      description: normalizeDescription(input.description),
    };
  }

  private async assertCanWrite(actor: PromptActor): Promise<void> {
    if (actor.canManageOrg) return;
    const memberships = await this.membershipsFor(actor.userId);
    if (await this.hasOrgViewer(memberships)) throw new PromptForbiddenError();
  }

  private async writeBanned(actor: PromptActor): Promise<boolean> {
    if (actor.canManageOrg) return false;
    try {
      return await this.hasOrgViewer(await this.membershipsFor(actor.userId));
    } catch {
      return false;
    }
  }

  private async membershipsFor(userId: ObjectId): Promise<MembershipRow[]> {
    if (this.deps?.loadMemberships) return this.deps.loadMemberships(userId);
    const rows = await this.db
      .collection<MembershipRow>("memberships")
      .find({ userId, organizationId: this.orgId, ...ACTIVE_MEMBERSHIP })
      .toArray();
    return rows;
  }

  private async hasOrgViewer(memberships: MembershipRow[]): Promise<boolean> {
    const orgScoped = memberships.filter((membership) => membership.teamId == null);
    if (orgScoped.length === 0) return false;
    const roles = await this.db
      .collection<{ _id: ObjectId; name: string; scope: string }>("roles")
      .find({ _id: { $in: orgScoped.map((membership) => membership.roleId) } })
      .toArray();
    const viewerIds = new Set(
      roles
        .filter((role) => role.name === "viewer" && role.scope === "organization")
        .map((role) => role._id.toString()),
    );
    return orgScoped.some((membership) => viewerIds.has(membership.roleId.toString()));
  }

  private toView(doc: PromptTemplateDocument, actor: PromptActor, writeBanned: boolean): PromptTemplateView {
    return {
      id: doc._id.toString(),
      name: doc.name,
      body: doc.body,
      description: doc.description,
      projectId: doc.projectId.toString(),
      createdBy: doc.createdBy.toString(),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
      canEdit: this.canEditDoc(doc, actor, writeBanned),
      version: doc.version ?? 1,
      versions: (doc.versions ?? [])
        .map((entry) => ({ version: entry.version, createdAt: entry.createdAt.toISOString() }))
        .sort((a, b) => b.version - a.version),
    };
  }

  private auditShape(doc: PromptTemplateDocument): Record<string, unknown> {
    return {
      name: doc.name,
      projectId: doc.projectId.toString(),
    };
  }

  private async auditChange(
    actor: PromptActor,
    action: "prompt.create" | "prompt.update" | "prompt.delete",
    id: ObjectId,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
  ): Promise<void> {
    await this.audit.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: actor.userId, type: "user" },
        action,
        resourceType: "promptTemplate",
        resourceId: id,
        before,
        after,
        headers: actor.headers ?? new Headers(),
      }),
    );
  }
}

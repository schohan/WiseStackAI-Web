import { type Db, type Filter, ObjectId } from "mongodb";
import { createAuditEntry } from "../audit/audit.helper";
import { AuditLogRepository } from "../audit/audit.repository";
import { MEMBERSHIP_STATUS } from "../membership/membership.schema";
import { TEAMS_COLLECTION } from "../teams/team.schema";
import { PromptTemplateRepository } from "./prompt.repository";
import { PRESETS_COLLECTION } from "../presets/preset.schema";
import { renderPromptTemplate } from "../../prompt-template-render";
import {
  duplicatePromptName,
  isDuplicateKeyError,
  PROMPT_BODY_MAX,
  PROMPT_DESCRIPTION_MAX,
  PROMPT_DUPLICATE_MAX_ATTEMPT,
  PROMPT_LIST_MAX,
  PROMPT_NAME_MAX,
  PROMPT_VISIBILITIES,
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
  type PromptVisibility,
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

export interface PromptTemplateView {
  id: string;
  name: string;
  body: string;
  description: string | null;
  visibility: PromptVisibility;
  teamId: string | null;
  teamName: string | null;
  presetId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  adminPrivateNote: boolean;
  /** Current version number. */
  version: number;
  /** Version history, newest first. Bodies are fetched per version. */
  versions: Array<{ version: number; createdAt: string }>;
}

/** One version's text, used to pin a prompt and to snapshot it onto runs. */
export interface PromptVersionView {
  templateId: string;
  name: string;
  version: number;
  body: string;
  currentVersion: number;
}

export interface PromptPinnedWorkspace {
  id: string;
  name: string;
  version: number;
}

export interface PromptTemplateListResult {
  items: PromptTemplateView[];
  total: number;
  teamDirectoryError: boolean;
}

interface AccessSnapshot {
  teamIds: ObjectId[];
  teamDirectoryError: boolean;
  writeBanned: boolean;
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

function parseOptionalObjectId(raw: string | null | undefined, label: string): ObjectId | null {
  if (raw == null || raw.trim() === "") return null;
  if (!ObjectId.isValid(raw)) {
    throw new PromptValidationError(`${label} is invalid`);
  }
  return new ObjectId(raw);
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

function uniqueIds(ids: Array<ObjectId | null | undefined>): ObjectId[] {
  const seen = new Set<string>();
  const out: ObjectId[] = [];
  for (const id of ids) {
    if (!id) continue;
    const key = id.toString();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(id);
  }
  return out;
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
    const snap = await this.accessSnapshot(actor);
    const limit = Math.min(PROMPT_LIST_MAX, Math.max(1, query.limit ?? PROMPT_LIST_MAX));
    const offset = Math.max(0, query.offset ?? 0);
    const filter = this.listFilter(query, actor, snap);
    const page = await this.repo.findPage(filter, offset, limit);
    const teamNames = await this.teamNames(page.items);
    return {
      items: page.items.map((doc) => this.toView(doc, actor, snap, teamNames)),
      total: page.total,
      teamDirectoryError: snap.teamDirectoryError,
    };
  }

  async get(id: ObjectId, actor: PromptActor): Promise<PromptTemplateView> {
    const doc = await this.requireReadable(id, actor);
    const snap = await this.accessSnapshot(actor);
    const teamNames = await this.teamNames([doc]);
    return this.toView(doc, actor, snap, teamNames);
  }

  async create(input: CreatePromptTemplateInput, actor: PromptActor): Promise<PromptTemplateView> {
    await this.assertCanWrite(actor);
    const fields = await this.normalizeFields(input, actor);
    const now = new Date();
    let doc: PromptTemplateDocument;
    try {
      doc = await this.repo.insert({
        organizationId: this.orgId,
        name: fields.name,
        body: fields.body,
        version: 1,
        versions: [{ version: 1, body: fields.body, createdBy: actor.userId, createdAt: now }],
        description: fields.description,
        visibility: fields.visibility,
        teamId: fields.teamId,
        presetId: parseOptionalObjectId(input.presetId, "presetId"),
        createdBy: actor.userId,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) throw new PromptNameConflictError(fields.name);
      throw err;
    }
    await this.auditChange(actor, "prompt.create", doc._id, null, this.auditShape(doc));
    const snap = await this.accessSnapshot(actor);
    const teamNames = await this.teamNames([doc]);
    return this.toView(doc, actor, snap, teamNames);
  }

  async update(
    id: ObjectId,
    input: UpdatePromptTemplateInput,
    actor: PromptActor,
  ): Promise<PromptTemplateView> {
    await this.assertCanWrite(actor);
    const existing = await this.requireReadable(id, actor);
    const snap = await this.accessSnapshot(actor);
    if (!this.canEditDoc(existing, actor, snap.writeBanned)) {
      throw new PromptForbiddenError();
    }
    const fields = await this.normalizeFields(input, actor);
    let doc: PromptTemplateDocument | null;
    try {
      const meta = {
        name: fields.name,
        description: fields.description,
        visibility: fields.visibility,
        teamId: fields.teamId,
      };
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
    const teamNames = await this.teamNames([doc]);
    return this.toView(doc, actor, snap, teamNames);
  }

  async delete(id: ObjectId, actor: PromptActor): Promise<void> {
    await this.assertCanWrite(actor);
    const existing = await this.requireReadable(id, actor);
    const snap = await this.accessSnapshot(actor);
    if (!this.canEditDoc(existing, actor, snap.writeBanned)) {
      throw new PromptForbiddenError();
    }
    const pins = await this.db
      .collection(PRESETS_COLLECTION)
      .countDocuments({ organizationId: this.orgId, "pinnedPrompt.templateId": id });
    if (pins > 0) throw new PromptPinnedError(pins);
    const removed = await this.repo.delete(id);
    if (!removed) throw new PromptNotFoundError();
    await this.auditChange(actor, "prompt.delete", id, this.auditShape(existing), null);
  }

  async duplicate(
    id: ObjectId,
    actor: PromptActor,
    presetId: string | null,
  ): Promise<PromptTemplateView> {
    await this.assertCanWrite(actor);
    const source = await this.requireReadable(id, actor);
    const workspaceId = parseOptionalObjectId(presetId, "presetId");
    let lastName = duplicatePromptName(source.name, 1);
    for (let attempt = 1; attempt <= PROMPT_DUPLICATE_MAX_ATTEMPT; attempt++) {
      lastName = duplicatePromptName(source.name, attempt);
      const now = new Date();
      try {
        const doc = await this.repo.insert({
          organizationId: this.orgId,
          name: lastName,
          body: source.body,
          version: 1,
          versions: [{ version: 1, body: source.body, createdBy: actor.userId, createdAt: now }],
          description: source.description,
          visibility: "private",
          teamId: null,
          presetId: workspaceId,
          createdBy: actor.userId,
          createdAt: now,
          updatedAt: now,
        });
        await this.auditChange(actor, "prompt.create", doc._id, null, this.auditShape(doc));
        const snap = await this.accessSnapshot(actor);
        const teamNames = await this.teamNames([doc]);
        return this.toView(doc, actor, snap, teamNames);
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
    options: { version?: number; variables?: Record<string, string> } = {},
  ): Promise<PromptRunBinding> {
    if (templateId == null || templateId.trim() === "") return {};
    if (!ObjectId.isValid(templateId)) throw new PromptNotFoundError();
    const doc = await this.requireReadable(new ObjectId(templateId), actor);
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

  /** Workspaces in this org that pin the prompt. */
  async pinnedBy(id: ObjectId, actor: PromptActor): Promise<PromptPinnedWorkspace[]> {
    await this.requireReadable(id, actor);
    const rows = await this.db
      .collection(PRESETS_COLLECTION)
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
    const snap = await this.accessSnapshot(actor);
    if (!this.canReadDoc(doc, actor, snap)) return "From a prompt you can't access";
    return edited ? `Edited from ${doc.name}` : `From ${doc.name}`;
  }

  async isViewerWriteBanned(actor: PromptActor): Promise<boolean> {
    if (actor.canManageOrg) return false;
    const memberships = await this.membershipsFor(actor.userId);
    return this.hasOrgViewer(memberships);
  }

  private async requireReadable(id: ObjectId, actor: PromptActor): Promise<PromptTemplateDocument> {
    const doc = await this.repo.findById(id);
    if (!doc) throw new PromptNotFoundError();
    const snap = await this.accessSnapshot(actor);
    if (!this.canReadDoc(doc, actor, snap)) throw new PromptNotFoundError();
    return doc;
  }

  private canReadDoc(doc: PromptTemplateDocument, actor: PromptActor, snap: AccessSnapshot): boolean {
    if (snap.teamDirectoryError && doc.visibility === "team") return false;
    if (actor.canManageOrg) return true;
    if (doc.visibility === "private") return doc.createdBy.equals(actor.userId);
    if (doc.visibility === "org") return true;
    if (doc.visibility === "team" && doc.teamId) {
      return snap.teamIds.some((id) => id.equals(doc.teamId));
    }
    return false;
  }

  private canEditDoc(doc: PromptTemplateDocument, actor: PromptActor, writeBanned: boolean): boolean {
    if (writeBanned) return false;
    if (actor.canManageOrg) return true;
    return doc.createdBy.equals(actor.userId);
  }

  private listFilter(
    query: ListPromptTemplatesQuery,
    actor: PromptActor,
    snap: AccessSnapshot,
  ): Filter<PromptTemplateDocument> {
    const and: Filter<PromptTemplateDocument>[] = [];
    if (snap.teamDirectoryError) {
      if (actor.canManageOrg) {
        and.push({ visibility: { $in: ["private", "org"] } });
      } else {
        and.push({
          $or: [
            { visibility: "private", createdBy: actor.userId },
            { visibility: "org" },
          ],
        });
      }
    } else if (!actor.canManageOrg) {
      const visibilityOr: Filter<PromptTemplateDocument>[] = [
        { visibility: "private", createdBy: actor.userId },
        { visibility: "org" },
      ];
      if (snap.teamIds.length > 0) {
        visibilityOr.push({ visibility: "team", teamId: { $in: snap.teamIds } });
      }
      and.push({ $or: visibilityOr });
    }

    if (query.presetId) {
      and.push({ presetId: parseOptionalObjectId(query.presetId, "presetId") ?? undefined });
    }
    if (query.excludePresetId) {
      const excluded = parseOptionalObjectId(query.excludePresetId, "presetId");
      if (excluded) and.push({ presetId: { $ne: excluded } });
    }
    if (query.mine) and.push({ createdBy: actor.userId });
    if (query.visibility) {
      if (!PROMPT_VISIBILITIES.includes(query.visibility)) {
        throw new PromptValidationError("visibility is invalid");
      }
      and.push({ visibility: query.visibility });
    }
    const q = query.q?.trim();
    if (q) {
      const pattern = escapeRegex(q);
      and.push({
        $or: [
          { name: { $regex: pattern, $options: "i" } },
          { body: { $regex: pattern, $options: "i" } },
        ],
      });
    }
    if (and.length === 0) return {};
    if (and.length === 1) return and[0] ?? {};
    return { $and: and };
  }

  private async normalizeFields(
    input: { name: string; body: string; description?: string | null; visibility: PromptVisibility; teamId?: string | null },
    actor: PromptActor,
  ): Promise<{ name: string; body: string; description: string | null; visibility: PromptVisibility; teamId: ObjectId | null }> {
    if (!PROMPT_VISIBILITIES.includes(input.visibility)) {
      throw new PromptValidationError("visibility is invalid");
    }
    const name = normalizeName(input.name);
    const body = normalizeBody(input.body);
    const description = normalizeDescription(input.description);
    if (input.visibility === "team") {
      const teamId = parseOptionalObjectId(input.teamId, "teamId");
      if (!teamId) throw new PromptValidationError("Select a team to share with a team.");
      await this.assertTeamAllowed(teamId, actor);
      return { name, body, description, visibility: "team", teamId };
    }
    return {
      name,
      body,
      description,
      visibility: input.visibility,
      teamId: null,
    };
  }

  private async assertTeamAllowed(teamId: ObjectId, actor: PromptActor): Promise<void> {
    const team = await this.db.collection(TEAMS_COLLECTION).findOne({
      _id: teamId,
      organizationId: this.orgId,
    });
    if (!team) throw new PromptValidationError("Select a team to share with a team.");
    if (actor.canManageOrg) return;
    const memberships = await this.membershipsFor(actor.userId);
    const allowed = memberships.some((membership) => membership.teamId?.equals(teamId));
    if (!allowed) throw new PromptValidationError("Select a team to share with a team.");
  }

  private async assertCanWrite(actor: PromptActor): Promise<void> {
    if (actor.canManageOrg) return;
    const memberships = await this.membershipsFor(actor.userId);
    if (await this.hasOrgViewer(memberships)) throw new PromptForbiddenError();
  }

  private async accessSnapshot(actor: PromptActor): Promise<AccessSnapshot> {
    try {
      const memberships = await this.membershipsFor(actor.userId);
      return {
        teamIds: uniqueIds(memberships.map((membership) => membership.teamId)),
        teamDirectoryError: false,
        writeBanned: !actor.canManageOrg && (await this.hasOrgViewer(memberships)),
      };
    } catch {
      return { teamIds: [], teamDirectoryError: true, writeBanned: false };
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

  private async teamNames(docs: PromptTemplateDocument[]): Promise<Map<string, string>> {
    const ids = uniqueIds(
      docs.filter((doc) => doc.visibility === "team").map((doc) => doc.teamId),
    );
    const names = new Map<string, string>();
    if (ids.length === 0) return names;
    const teams = await this.db
      .collection<{ _id: ObjectId; name: string }>(TEAMS_COLLECTION)
      .find({ _id: { $in: ids }, organizationId: this.orgId })
      .toArray();
    for (const team of teams) names.set(team._id.toString(), team.name);
    return names;
  }

  private toView(
    doc: PromptTemplateDocument,
    actor: PromptActor,
    snap: AccessSnapshot,
    teamNames: Map<string, string>,
  ): PromptTemplateView {
    const teamId = doc.teamId?.toString() ?? null;
    return {
      id: doc._id.toString(),
      name: doc.name,
      body: doc.body,
      description: doc.description,
      visibility: doc.visibility,
      teamId,
      teamName: doc.visibility === "team" && teamId ? teamNames.get(teamId) ?? null : null,
      presetId: doc.presetId?.toString() ?? null,
      createdBy: doc.createdBy.toString(),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
      canEdit: this.canEditDoc(doc, actor, snap.writeBanned),
      adminPrivateNote:
        doc.visibility === "private" &&
        !doc.createdBy.equals(actor.userId) &&
        actor.canManageOrg,
      version: doc.version ?? 1,
      versions: (doc.versions ?? [])
        .map((entry) => ({ version: entry.version, createdAt: entry.createdAt.toISOString() }))
        .sort((a, b) => b.version - a.version),
    };
  }

  private auditShape(doc: PromptTemplateDocument): Record<string, unknown> {
    return {
      name: doc.name,
      visibility: doc.visibility,
      teamId: doc.teamId?.toString() ?? null,
      presetId: doc.presetId?.toString() ?? null,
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

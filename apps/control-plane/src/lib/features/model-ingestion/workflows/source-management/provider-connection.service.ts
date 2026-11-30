import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../../../../modules/audit/audit.repository";
import { createAuditEntry } from "../../../../modules/audit/audit.helper";
import { encryptSecret } from "./credentials-crypto";
import { ProviderConnectionRepository } from "./provider-connection.repository";
import {
  isAggregateAdapter,
  isProviderConnectionAdapter,
  ProviderConnectionConflictError,
  ProviderConnectionNotFoundError,
  ProviderConnectionRevisionConflictError,
  ProviderConnectionValidationError,
  type EncryptedSecret,
  type ImportProviderConnectionsResult,
  type ProviderConnectionDocument,
  type ProviderConnectionStatus,
  type ProviderConnectionView,
  type ProviderConnectionWrite,
} from "./provider-connection.schema";
import {
  providerConnectionAuditSnapshot,
  toProviderConnectionView,
} from "./provider-connection.view";

export interface ProviderConnectionAdminContext {
  headers: Headers;
  actorId: ObjectId;
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isDuplicateKey(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  );
}

function optionalUrl(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new ProviderConnectionValidationError(`${field} must be a string`);
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new ProviderConnectionValidationError(`${field} must be an http(s) URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ProviderConnectionValidationError(`${field} must be an http(s) URL`);
  }
  return value;
}

export function requireSlug(value: unknown, field = "slug"): string {
  if (typeof value !== "string" || !SLUG_PATTERN.test(value)) {
    throw new ProviderConnectionValidationError(
      `${field} must be lowercase letters, numbers, and hyphens`,
    );
  }
  return value;
}

export function normalizeWrite(input: ProviderConnectionWrite): ProviderConnectionWrite {
  const name = input.name?.trim() ?? "";
  if (!name) throw new ProviderConnectionValidationError("name is required");
  if (!isProviderConnectionAdapter(input.adapter)) {
    throw new ProviderConnectionValidationError("adapter is not supported");
  }
  const slug = requireSlug(input.slug);
  const status: ProviderConnectionStatus = input.status === "inactive" ? "inactive" : "active";
  const catalogRaw = input.catalogProviderSlug?.trim() || null;
  const catalogProviderSlug = isAggregateAdapter(input.adapter)
    ? null
    : requireSlug(catalogRaw, "catalogProviderSlug");

  return {
    name,
    slug,
    description: input.description?.trim() ?? "",
    adapter: input.adapter,
    website: optionalUrl(input.website, "website"),
    apiBaseUrl: optionalUrl(input.apiBaseUrl, "apiBaseUrl"),
    modelsUrl: optionalUrl(input.modelsUrl, "modelsUrl"),
    docsUrl: optionalUrl(input.docsUrl, "docsUrl"),
    termsUrl: optionalUrl(input.termsUrl, "termsUrl"),
    catalogProviderSlug,
    modelCreatorKeys: input.adapter === "openrouter"
      ? [...new Set((input.modelCreatorKeys ?? []).map((key) => requireSlug(key, "modelCreatorKeys")))]
      : [],
    status,
    apiKey: input.apiKey,
    secretKey: input.secretKey,
  };
}

export function mergeConnectionWrite(
  existing: ProviderConnectionDocument,
  input: Partial<ProviderConnectionWrite>,
): ProviderConnectionWrite {
  return normalizeWrite({
    name: input.name ?? existing.name,
    slug: input.slug ?? existing.slug,
    description: input.description ?? existing.description,
    adapter: input.adapter ?? existing.adapter,
    website: input.website === undefined ? existing.website : input.website,
    apiBaseUrl: input.apiBaseUrl === undefined ? existing.apiBaseUrl : input.apiBaseUrl,
    modelsUrl: input.modelsUrl === undefined ? existing.modelsUrl : input.modelsUrl,
    docsUrl: input.docsUrl === undefined ? existing.docsUrl : input.docsUrl,
    termsUrl: input.termsUrl === undefined ? existing.termsUrl : input.termsUrl,
    catalogProviderSlug: input.catalogProviderSlug === undefined ? existing.catalogProviderSlug : input.catalogProviderSlug,
    modelCreatorKeys: input.modelCreatorKeys ?? existing.modelCreatorKeys,
    status: input.status ?? existing.status,
  });
}

type SecretInstruction = "keep" | "clear" | string;

function secretInstruction(
  present: boolean,
  value: string | null | undefined,
  field: string,
): SecretInstruction {
  if (!present) return "keep";
  if (value === null || value === undefined) return "clear";
  if (typeof value !== "string") {
    throw new ProviderConnectionValidationError(`${field} must be a string`);
  }
  if (value.trim() === "") return "clear";
  return value;
}

function applySecret(
  instruction: SecretInstruction,
  current: EncryptedSecret | undefined,
): EncryptedSecret | undefined {
  if (instruction === "keep") return current;
  if (instruction === "clear") return undefined;
  return encryptSecret(instruction);
}

export function patchFromRequestBody(
  body: Record<string, unknown>,
): Partial<ProviderConnectionWrite> & { apiKeyPresent?: boolean; secretKeyPresent?: boolean } {
  const patch: Partial<ProviderConnectionWrite> & {
    apiKeyPresent?: boolean;
    secretKeyPresent?: boolean;
  } = {};
  if (typeof body.name === "string") patch.name = body.name;
  if (typeof body.slug === "string") patch.slug = body.slug;
  if (typeof body.description === "string") patch.description = body.description;
  if (body.adapter !== undefined) {
    if (!isProviderConnectionAdapter(body.adapter)) {
      throw new ProviderConnectionValidationError("adapter is not supported");
    }
    patch.adapter = body.adapter;
  }
  for (const field of ["website", "apiBaseUrl", "modelsUrl", "docsUrl", "termsUrl"] as const) {
    if (body[field] === null || typeof body[field] === "string") {
      patch[field] = body[field] as string | null;
    }
  }
  if (body.catalogProviderSlug === null || typeof body.catalogProviderSlug === "string") {
    patch.catalogProviderSlug = body.catalogProviderSlug;
  }
  if (body.modelCreatorKeys !== undefined) {
    if (!Array.isArray(body.modelCreatorKeys) || !body.modelCreatorKeys.every((key) => typeof key === "string")) {
      throw new ProviderConnectionValidationError("modelCreatorKeys must be a list of creator keys");
    }
    patch.modelCreatorKeys = body.modelCreatorKeys;
  }
  if (body.status === "active" || body.status === "inactive") patch.status = body.status;
  if (Object.prototype.hasOwnProperty.call(body, "apiKey")) {
    patch.apiKey = typeof body.apiKey === "string" ? body.apiKey : null;
    patch.apiKeyPresent = true;
  }
  if (Object.prototype.hasOwnProperty.call(body, "secretKey")) {
    patch.secretKey = typeof body.secretKey === "string" ? body.secretKey : null;
    patch.secretKeyPresent = true;
  }
  return patch;
}

export function parseImportBody(body: unknown): unknown[] {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ProviderConnectionValidationError("JSON must be an object with a providers array");
  }
  const providers = (body as { providers?: unknown }).providers;
  if (!Array.isArray(providers)) {
    throw new ProviderConnectionValidationError("JSON must be an object with a providers array");
  }
  return providers;
}

function writeFromImportRow(row: unknown): ProviderConnectionWrite {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw new ProviderConnectionValidationError("provider row must be an object");
  }
  const record = row as Record<string, unknown>;
  if (!isProviderConnectionAdapter(record.adapter)) {
    throw new ProviderConnectionValidationError("adapter is not supported");
  }
  return normalizeWrite({
    name: typeof record.name === "string" ? record.name : "",
    slug: typeof record.slug === "string" ? record.slug : "",
    description: typeof record.description === "string" ? record.description : "",
    adapter: record.adapter,
    website: typeof record.website === "string" ? record.website : null,
    apiBaseUrl: typeof record.apiBaseUrl === "string" ? record.apiBaseUrl : null,
    modelsUrl: typeof record.modelsUrl === "string" ? record.modelsUrl : null,
    docsUrl: typeof record.docsUrl === "string" ? record.docsUrl : null,
    termsUrl: typeof record.termsUrl === "string" ? record.termsUrl : null,
    catalogProviderSlug:
      typeof record.catalogProviderSlug === "string" ? record.catalogProviderSlug : null,
    status: record.status === "inactive" ? "inactive" : "active",
    apiKey: Object.prototype.hasOwnProperty.call(record, "apiKey")
      ? (record.apiKey as string | null)
      : undefined,
    secretKey: Object.prototype.hasOwnProperty.call(record, "secretKey")
      ? (record.secretKey as string | null)
      : undefined,
  });
}

export class ProviderConnectionService {
  private repo: ProviderConnectionRepository;
  private auditRepo: AuditLogRepository;

  constructor(db: Db) {
    this.repo = new ProviderConnectionRepository(db);
    this.auditRepo = new AuditLogRepository(db);
  }

  async list(): Promise<ProviderConnectionView[]> {
    const docs = await this.repo.list();
    return docs.map(toProviderConnectionView);
  }

  async get(id: string): Promise<ProviderConnectionView> {
    const doc = await this.requireDoc(id);
    return toProviderConnectionView(doc);
  }

  async create(input: ProviderConnectionWrite, ctx: ProviderConnectionAdminContext): Promise<ProviderConnectionView> {
    const write = normalizeWrite(input);
    const now = new Date();
    const credentials = {
      apiKey: applySecret(secretInstruction(input.apiKey !== undefined, input.apiKey, "apiKey"), undefined),
      secretKey: applySecret(
        secretInstruction(input.secretKey !== undefined, input.secretKey, "secretKey"),
        undefined,
      ),
      updatedAt: now,
    };
    const doc: Omit<ProviderConnectionDocument, "_id"> = {
      name: write.name,
      slug: write.slug,
      description: write.description ?? "",
      adapter: write.adapter,
      website: write.website,
      apiBaseUrl: write.apiBaseUrl,
      modelsUrl: write.modelsUrl,
      docsUrl: write.docsUrl,
      termsUrl: write.termsUrl,
      catalogProviderSlug: write.catalogProviderSlug,
      modelCreatorKeys: write.modelCreatorKeys,
      status: write.status ?? "active",
      credentials,
      createdAt: now,
      updatedAt: now,
    };

    let created: ProviderConnectionDocument;
    try {
      created = await this.repo.insert(doc);
    } catch (err) {
      if (isDuplicateKey(err)) throw new ProviderConnectionConflictError(write.slug);
      throw err;
    }

    const view = toProviderConnectionView(created);
    await this.audit(ctx, "provider_connection.create", created._id, null, view);
    return view;
  }

  async update(
    id: string,
    input: Partial<ProviderConnectionWrite> & { apiKeyPresent?: boolean; secretKeyPresent?: boolean },
    ctx: ProviderConnectionAdminContext,
    options?: { expectedUpdatedAt: Date; preserveCredentials?: boolean },
  ): Promise<ProviderConnectionView> {
    const existing = await this.requireDoc(id);
    if (options && existing.updatedAt.getTime() !== options.expectedUpdatedAt.getTime()) {
      throw new ProviderConnectionRevisionConflictError();
    }
    const merged = mergeConnectionWrite(existing, input);

    if (merged.slug !== existing.slug) {
      const clash = await this.repo.findBySlug(merged.slug);
      if (clash && !clash._id.equals(existing._id)) {
        throw new ProviderConnectionConflictError(merged.slug);
      }
    }

    const set: Partial<ProviderConnectionDocument> = {
      name: merged.name,
      slug: merged.slug,
      description: merged.description ?? "",
      adapter: merged.adapter,
      website: merged.website,
      apiBaseUrl: merged.apiBaseUrl,
      modelsUrl: merged.modelsUrl,
      docsUrl: merged.docsUrl,
      termsUrl: merged.termsUrl,
      catalogProviderSlug: merged.catalogProviderSlug,
      modelCreatorKeys: merged.modelCreatorKeys,
      status: merged.status ?? existing.status,
    };
    if (!options?.preserveCredentials) {
      const apiKey = applySecret(
        secretInstruction(input.apiKeyPresent === true || input.apiKey !== undefined, input.apiKey, "apiKey"),
        existing.credentials?.apiKey,
      );
      const secretKey = applySecret(
        secretInstruction(input.secretKeyPresent === true || input.secretKey !== undefined, input.secretKey, "secretKey"),
        existing.credentials?.secretKey,
      );
      set.credentials = {
        ...(apiKey ? { apiKey } : {}),
        ...(secretKey ? { secretKey } : {}),
        updatedAt: new Date(),
      };
    }

    const updated = await this.repo.update(existing._id, set, options?.expectedUpdatedAt);
    if (!updated && options) throw new ProviderConnectionRevisionConflictError();
    if (!updated) throw new ProviderConnectionNotFoundError(id);

    const before = toProviderConnectionView(existing);
    const view = toProviderConnectionView(updated);
    await this.audit(ctx, "provider_connection.update", updated._id, before, view);
    return view;
  }

  async remove(id: string, ctx: ProviderConnectionAdminContext): Promise<void> {
    const existing = await this.requireDoc(id);
    const before = toProviderConnectionView(existing);
    const deleted = await this.repo.delete(existing._id);
    if (!deleted) throw new ProviderConnectionNotFoundError(id);
    await this.audit(ctx, "provider_connection.delete", existing._id, before, null);
  }

  async importConnections(
    body: unknown,
    ctx: ProviderConnectionAdminContext,
  ): Promise<ImportProviderConnectionsResult> {
    const rows = parseImportBody(body);
    const created: string[] = [];
    const updated: string[] = [];
    const errors: ImportProviderConnectionsResult["errors"] = [];

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const slugHint =
        row && typeof row === "object" && typeof (row as { slug?: unknown }).slug === "string"
          ? (row as { slug: string }).slug
          : undefined;
      try {
        const write = writeFromImportRow(row);
        const existing = await this.repo.findBySlug(write.slug);
        if (!existing) {
          await this.create(write, ctx);
          created.push(write.slug);
        } else {
          await this.update(
            existing._id.toString(),
            {
              ...write,
              apiKeyPresent: write.apiKey !== undefined,
              secretKeyPresent: write.secretKey !== undefined,
            },
            ctx,
          );
          updated.push(write.slug);
        }
      } catch (err) {
        errors.push({
          index,
          slug: slugHint,
          message: err instanceof Error ? err.message : "Invalid provider row",
        });
      }
    }

    const result = { created, updated, errors };
    await this.auditImportResult(result, ctx);
    return result;
  }

  async auditImportResult(
    { created, updated, errors }: ImportProviderConnectionsResult,
    ctx: ProviderConnectionAdminContext,
  ): Promise<void> {
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action: "provider_connection.import",
        resourceType: "provider_connection",
        resourceId: null,
        after: {
          created,
          updated,
          errorCount: errors.length,
        },
        headers: ctx.headers,
      }),
    );
  }

  private async requireDoc(id: string): Promise<ProviderConnectionDocument> {
    if (!ObjectId.isValid(id)) throw new ProviderConnectionNotFoundError(id);
    const doc = await this.repo.findById(new ObjectId(id));
    if (!doc) throw new ProviderConnectionNotFoundError(id);
    return doc;
  }

  private async audit(
    ctx: ProviderConnectionAdminContext,
    action:
      | "provider_connection.create"
      | "provider_connection.update"
      | "provider_connection.delete",
    resourceId: ObjectId,
    before: ProviderConnectionView | null,
    after: ProviderConnectionView | null,
  ): Promise<void> {
    await this.auditRepo.log(
      createAuditEntry({
        organizationId: null,
        actor: { userId: ctx.actorId, type: "user" },
        action,
        resourceType: "provider_connection",
        resourceId,
        before: before ? providerConnectionAuditSnapshot(before) : null,
        after: after ? providerConnectionAuditSnapshot(after) : null,
        headers: ctx.headers,
      }),
    );
  }
}

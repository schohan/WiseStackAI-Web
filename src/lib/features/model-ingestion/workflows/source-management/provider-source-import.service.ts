import { createHash } from "node:crypto";
import type { Db } from "mongodb";
import { z } from "zod";
import { ProviderConnectionRepository } from "./provider-connection.repository";
import {
  PROVIDER_CONNECTION_ADAPTERS,
  ProviderConnectionConflictError,
  ProviderConnectionNotFoundError,
  ProviderConnectionRevisionConflictError,
  ProviderConnectionValidationError,
  type ImportProviderConnectionsResult,
  type ProviderConnectionDocument,
  type ProviderConnectionWrite,
  type ProviderSourceImportField,
  type ProviderSourceImportPreview,
  type ProviderSourceImportRow,
  type ProviderSourceImportValue,
} from "./provider-connection.schema";
import {
  mergeConnectionWrite,
  normalizeWrite,
  parseImportBody,
  ProviderConnectionService,
  requireSlug,
  type ProviderConnectionAdminContext,
} from "./provider-connection.service";
import { logger } from "../../../../shared/logger";

const urlFields = ["website", "apiBaseUrl", "modelsUrl", "docsUrl", "termsUrl"] as const;
const fields: ProviderSourceImportField[] = [
  "name", "slug", "description", "adapter", "catalogProviderSlug", "modelCreatorKeys", ...urlFields, "status",
];
const routingFields: ProviderSourceImportField[] = ["adapter", "catalogProviderSlug", "apiBaseUrl", "modelsUrl"];

const nullableText = z.string().nullable().optional();
const sourceRowSchema = z.strictObject({
  name: z.string(),
  slug: z.string(),
  adapter: z.enum(PROVIDER_CONNECTION_ADAPTERS),
  status: z.enum(["active", "inactive"]).optional(),
  description: z.string().optional(),
  catalogProviderSlug: nullableText,
  modelCreatorKeys: z.array(z.string()).optional(),
  website: nullableText,
  apiBaseUrl: nullableText,
  modelsUrl: nullableText,
  docsUrl: nullableText,
  termsUrl: nullableText,
});

const selectionSchema = z.array(z.strictObject({
  index: z.number().int().nonnegative(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})).min(1);

interface PlannedImportRow {
  row: ProviderSourceImportRow;
  write: ProviderConnectionWrite;
  existing?: ProviderConnectionDocument;
}

function rowSlug(row: unknown): string | undefined {
  if (!row || typeof row !== "object" || !("slug" in row)) return undefined;
  return typeof row.slug === "string" ? row.slug : undefined;
}

function hasEmbeddedCredentials(value: string): boolean {
  const url = new URL(value);
  return Boolean(url.username || url.password || [...url.searchParams.keys()].some(
    (key) => /^(?:api[-_]?key|key|token|access[-_]?token|password|secret|signature|sig)$/i.test(key),
  ));
}

function readRow(row: unknown): z.infer<typeof sourceRowSchema> {
  if (row && typeof row === "object" && ("apiKey" in row || "secretKey" in row || "credentials" in row)) {
    throw new ProviderConnectionValidationError("Remove credentials from the file and enter them on the source after import.");
  }
  const validation = sourceRowSchema.safeParse(row);
  if (!validation.success) {
    const issue = validation.error.issues[0];
    if (issue?.code === "unrecognized_keys") {
      throw new ProviderConnectionValidationError(`Unsupported fields: ${issue.keys.join(", ")}`);
    }
    const field = issue?.path[0];
    throw new ProviderConnectionValidationError(field ? `Invalid or missing ${String(field)}` : "Provider row must be an object");
  }
  requireSlug(validation.data.slug);
  return validation.data;
}

function displayValue(field: ProviderSourceImportField, value: ProviderSourceImportValue): ProviderSourceImportValue {
  if (typeof value !== "string" || !urlFields.some((urlField) => field === urlField)) return value;
  return hasEmbeddedCredentials(value) ? "[URL with embedded credentials]" : value;
}

function planRow(
  index: number,
  row: z.infer<typeof sourceRowSchema>,
  existing?: ProviderConnectionDocument,
): PlannedImportRow {
  if (row.status === "active" && existing?.status !== "active") {
    throw new ProviderConnectionValidationError("Import this source as inactive. Test the connection before activating it.");
  }
  const write = existing
    ? mergeConnectionWrite(existing, row)
    : normalizeWrite({ ...row, status: "inactive" });
  for (const field of urlFields) {
    const value = write[field];
    if (row[field] !== undefined && value && hasEmbeddedCredentials(value)) {
      throw new ProviderConnectionValidationError(`Remove embedded credentials from ${field}.`);
    }
  }

  const before = existing ? mergeConnectionWrite(existing, {}) : null;
  const changes: ProviderSourceImportRow["changes"] = [];
  for (const field of fields) {
    const previous = before?.[field] ?? null;
    const next = write[field] ?? null;
    if (JSON.stringify(previous) === JSON.stringify(next)) continue;
    if (!existing && (next === "" || (Array.isArray(next) && next.length === 0))) continue;
    changes.push({ field, before: displayValue(field, previous), after: displayValue(field, next) });
  }
  if (existing?.status === "active" && write.status === "active" && changes.some(({ field }) => routingFields.includes(field))) {
    throw new ProviderConnectionValidationError("Deactivate this source before importing changes to its adapter, catalog mapping, or API endpoints.");
  }

  const fingerprint = createHash("sha256")
    .update(JSON.stringify([index, existing?._id, existing?.updatedAt, before, write]))
    .digest("hex");
  const action = existing ? "update" : "create";
  return {
    row: {
      index,
      slug: write.slug,
      name: write.name,
      action: existing && changes.length === 0 ? "unchanged" : action,
      fingerprint,
      changes,
    },
    write,
    existing,
  };
}

export class ProviderSourceImportService {
  private readonly repository: ProviderConnectionRepository;
  private readonly connections: ProviderConnectionService;

  constructor(db: Db) {
    this.repository = new ProviderConnectionRepository(db);
    this.connections = new ProviderConnectionService(db);
  }

  private async plan(body: unknown) {
    const rows = parseImportBody(body);
    const sources = new Map((await this.repository.list()).map((source) => [source.slug, source]));
    const duplicateSlugs = new Set<string>();
    const seen = new Set<string>();
    for (const row of rows) {
      const slug = rowSlug(row);
      if (!slug) continue;
      if (seen.has(slug)) duplicateSlugs.add(slug);
      seen.add(slug);
    }

    const entries = new Map<number, PlannedImportRow>();
    const errors: ProviderSourceImportPreview["errors"] = [];
    for (const [index, row] of rows.entries()) {
      const slug = rowSlug(row);
      try {
        const input = readRow(row);
        if (duplicateSlugs.has(input.slug)) {
          throw new ProviderConnectionValidationError("This slug appears more than once in the file. Keep one row per slug.");
        }
        entries.set(index, planRow(index, input, sources.get(input.slug)));
      } catch (err) {
        if (!(err instanceof ProviderConnectionValidationError)) throw err;
        errors.push({ index, slug, message: err.message });
      }
    }
    return { entries, errors };
  }

  async preview(body: unknown): Promise<ProviderSourceImportPreview> {
    const { entries, errors } = await this.plan(body);
    return { rows: [...entries.values()].map(({ row }) => row), errors };
  }

  async apply(
    body: unknown,
    selection: unknown,
    ctx: ProviderConnectionAdminContext,
  ): Promise<ImportProviderConnectionsResult> {
    const parsed = selectionSchema.safeParse(selection);
    if (!parsed.success || new Set(parsed.data.map(({ index }) => index)).size !== parsed.data.length) {
      throw new ProviderConnectionValidationError("Select one or more distinct rows from the import preview.");
    }

    const { entries, errors } = await this.plan(body);
    const errorsByIndex = new Map(errors.map((row) => [row.index, row]));
    const result: ImportProviderConnectionsResult = { created: [], updated: [], errors: [] };
    for (const { index, fingerprint } of parsed.data) {
      const entry = entries.get(index);
      if (!entry || entry.row.action === "unchanged" || entry.row.fingerprint !== fingerprint) {
        result.errors.push(errorsByIndex.get(index) ?? {
          index,
          slug: entry?.row.slug,
          message: "This row changed since preview. Preview the file again.",
        });
        continue;
      }
      const { row, write, existing } = entry;
      try {
        if (existing) {
          await this.connections.update(existing._id.toHexString(), write, ctx, {
            expectedUpdatedAt: existing.updatedAt,
            preserveCredentials: true,
          });
          result.updated.push(row.slug);
        } else {
          await this.connections.create(write, ctx);
          result.created.push(row.slug);
        }
      } catch (err) {
        if (err instanceof ProviderConnectionRevisionConflictError || err instanceof ProviderConnectionConflictError || err instanceof ProviderConnectionNotFoundError) {
          result.errors.push({ index, slug: row.slug, message: "This source changed since preview. Preview the file again." });
        } else if (err instanceof ProviderConnectionValidationError) {
          result.errors.push({ index, slug: row.slug, message: err.message });
        } else {
          logger.error({ index, err }, "[provider-source-import] Failed to apply row");
          result.errors.push({ index, slug: row.slug, message: "Could not apply this row. Preview the file again before retrying." });
        }
      }
    }

    await this.connections.auditImportResult(result, ctx);
    return result;
  }
}

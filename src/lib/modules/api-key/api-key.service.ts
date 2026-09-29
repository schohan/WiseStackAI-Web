import { randomBytes, createHash } from "node:crypto";
import { type Db, ObjectId } from "mongodb";
import { AuditLogRepository } from "../audit/audit.repository";
import { createAuditEntry } from "../audit/audit.helper";
import { ApiKeyRepository } from "./api-key.repository";
import { permissionKeysForUser } from "../../middleware/rbac";
import {
  API_KEY_PREFIX,
  API_KEY_RANDOM_BYTES,
  type ApiKeyDocument,
  type CreateApiKeyInput,
  type CreateApiKeyResult,
  ApiKeyNotFoundError,
  ApiKeyAlreadyRevokedError,
  ApiKeyInvalidError,
  ApiKeyPermissionEscalationError,
  ApiKeySystemScopeError,
} from "./api-key.schema";

// ── Types ────────────────────────────────────────────────────────────

interface ApiKeyContext {
  headers: Headers;
  actorId: ObjectId;
}

// ── Helpers ──────────────────────────────────────────────────────────

function hashKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

function generateRawKey(): string {
  const random = randomBytes(API_KEY_RANDOM_BYTES).toString("hex");
  return `${API_KEY_PREFIX}${random}`;
}

// ── Service ──────────────────────────────────────────────────────────

export class ApiKeyService {
  private repo: ApiKeyRepository;
  private auditRepo: AuditLogRepository;

  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {
    this.repo = new ApiKeyRepository(db, orgId);
    this.auditRepo = new AuditLogRepository(db);
  }

  async createApiKey(
    input: CreateApiKeyInput,
    ctx: ApiKeyContext,
  ): Promise<CreateApiKeyResult> {
    if (input.scope === "system") {
      throw new ApiKeySystemScopeError();
    }

    const held = await permissionKeysForUser(this.db, ctx.actorId, this.orgId);
    for (const permission of input.permissions) {
      if (!held.has(permission)) {
        throw new ApiKeyPermissionEscalationError(permission);
      }
    }

    const rawKey = generateRawKey();
    const hashed = hashKey(rawKey);
    const prefix = rawKey.slice(0, 8);

    const doc = await this.repo.create(input, prefix, hashed, ctx.actorId);

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "apikey.create",
        resourceType: "apiKey",
        resourceId: doc._id,
        after: { ...doc, hashedKey: "[REDACTED]" } as unknown as Record<
          string,
          unknown
        >,
        headers: ctx.headers,
      }),
    );

    const { hashedKey: _, ...safeDoc } = doc;

    return { apiKey: safeDoc, rawKey };
  }

  async revokeApiKey(
    keyId: ObjectId,
    ctx: ApiKeyContext,
  ): Promise<void> {
    const existing = await this.repo.findById(keyId);
    if (!existing) {
      throw new ApiKeyNotFoundError(keyId.toString());
    }

    if (existing.status === "revoked") {
      throw new ApiKeyAlreadyRevokedError(keyId.toString());
    }

    const revoked = await this.repo.revoke(keyId, ctx.actorId);
    if (!revoked) {
      throw new ApiKeyNotFoundError(keyId.toString());
    }

    await this.auditRepo.log(
      createAuditEntry({
        organizationId: this.orgId,
        actor: { userId: ctx.actorId, type: "user" },
        action: "apikey.revoke",
        resourceType: "apiKey",
        resourceId: keyId,
        before: {
          ...existing,
          hashedKey: "[REDACTED]",
        } as unknown as Record<string, unknown>,
        after: {
          ...revoked,
          hashedKey: "[REDACTED]",
        } as unknown as Record<string, unknown>,
        headers: ctx.headers,
      }),
    );
  }

  /**
   * Validates a raw API key for authentication.
   * Hashes the key, looks it up, checks status/expiry, and updates lastUsedAt.
   */
  async validateApiKey(
    rawKey: string,
  ): Promise<ApiKeyDocument> {
    const hashed = hashKey(rawKey);
    const keyDoc = await this.repo.findByHashedKey(hashed);

    if (!keyDoc) {
      throw new ApiKeyInvalidError();
    }

    if (keyDoc.status === "revoked") {
      throw new ApiKeyInvalidError();
    }

    if (keyDoc.status === "expired") {
      throw new ApiKeyInvalidError();
    }

    if (keyDoc.expiresAt && keyDoc.expiresAt <= new Date()) {
      await this.db
        .collection("apiKeys")
        .updateOne({ _id: keyDoc._id }, { $set: { status: "expired" } });
      throw new ApiKeyInvalidError();
    }

    await this.repo.updateLastUsed(keyDoc._id);

    return keyDoc;
  }

  async listApiKeys(): Promise<Omit<ApiKeyDocument, "hashedKey">[]> {
    return this.repo.findByOrg();
  }

  async getApiKey(
    keyId: ObjectId,
  ): Promise<Omit<ApiKeyDocument, "hashedKey"> | null> {
    return this.repo.findByIdWithoutHash(keyId);
  }
}

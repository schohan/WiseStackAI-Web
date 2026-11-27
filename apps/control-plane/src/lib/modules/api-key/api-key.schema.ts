import type { ObjectId } from "mongodb";

// ── Collection ───────────────────────────────────────────────────────

export const API_KEYS_COLLECTION = "apiKeys";

// ── Constants ────────────────────────────────────────────────────────

export const API_KEY_PREFIX = "wsk_";
export const API_KEY_RANDOM_BYTES = 16; // 16 bytes → 32 hex chars

// ── Document ─────────────────────────────────────────────────────────

export type ApiKeyScope = "system" | "organization";
export type ApiKeyStatus = "active" | "revoked" | "expired";

export interface ApiKeyDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  prefix: string;
  hashedKey: string;
  label: string;
  scope: ApiKeyScope;
  permissions: string[];
  createdBy: ObjectId;
  revokedBy?: ObjectId;
  revokedAt?: Date;
  expiresAt?: Date;
  lastUsedAt?: Date;
  status: ApiKeyStatus;
  createdAt: Date;
}

// ── Input types ──────────────────────────────────────────────────────

export interface CreateApiKeyInput {
  label: string;
  scope: ApiKeyScope;
  permissions: string[];
  expiresAt?: Date;
}

// ── Response type (key returned once at creation) ────────────────────

export interface CreateApiKeyResult {
  apiKey: Omit<ApiKeyDocument, "hashedKey">;
  rawKey: string;
}

// ── Error classes ────────────────────────────────────────────────────

export class ApiKeyNotFoundError extends Error {
  constructor(id: string) {
    super(`API key "${id}" not found`);
    this.name = "ApiKeyNotFoundError";
  }
}

export class ApiKeyAlreadyRevokedError extends Error {
  constructor(id: string) {
    super(`API key "${id}" is already revoked`);
    this.name = "ApiKeyAlreadyRevokedError";
  }
}

export class ApiKeyExpiredError extends Error {
  constructor() {
    super("API key has expired");
    this.name = "ApiKeyExpiredError";
  }
}

export class ApiKeyInvalidError extends Error {
  constructor() {
    super("Invalid or inactive API key");
    this.name = "ApiKeyInvalidError";
  }
}

export class ApiKeySystemScopeError extends Error {
  constructor() {
    super("System-scoped API keys cannot be created on an organization route");
    this.name = "ApiKeySystemScopeError";
  }
}

export class ApiKeyPermissionEscalationError extends Error {
  constructor(permission: string) {
    super(
      `API key permission "${permission}" is not held by the creating user`,
    );
    this.name = "ApiKeyPermissionEscalationError";
  }
}

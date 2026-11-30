import type { ObjectId } from "mongodb";

export const PROVIDER_CONNECTIONS_COLLECTION = "providerConnections";

export const PROVIDER_CONNECTION_ADAPTERS = [
  "openrouter",
  "openai-compatible",
  "anthropic",
  "artificial-analysis",
] as const;

export type ProviderConnectionAdapter = (typeof PROVIDER_CONNECTION_ADAPTERS)[number];

export type ProviderConnectionStatus = "active" | "inactive";

export const AGGREGATE_PROVIDER_ADAPTERS = ["openrouter", "artificial-analysis"] as const;

export function isAggregateAdapter(adapter: ProviderConnectionAdapter): boolean {
  return (AGGREGATE_PROVIDER_ADAPTERS as readonly string[]).includes(adapter);
}

export function isProviderConnectionAdapter(
  value: unknown,
): value is ProviderConnectionAdapter {
  return (
    typeof value === "string" &&
    (PROVIDER_CONNECTION_ADAPTERS as readonly string[]).includes(value)
  );
}

/** AES-256-GCM payload. Plaintext never lives on the document. */
export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  tag: string;
}

export interface ProviderConnectionCredentials {
  apiKey?: EncryptedSecret;
  secretKey?: EncryptedSecret;
  updatedAt?: Date;
}

export interface ProviderConnectionDocument {
  _id: ObjectId;
  name: string;
  slug: string;
  description: string;
  adapter: ProviderConnectionAdapter;
  website?: string | null;
  apiBaseUrl?: string | null;
  modelsUrl?: string | null;
  docsUrl?: string | null;
  termsUrl?: string | null;
  /** Catalog provider slug for a direct source. Empty for aggregate sources. */
  catalogProviderSlug?: string | null;
  modelCreatorKeys?: string[];
  status: ProviderConnectionStatus;
  credentials: ProviderConnectionCredentials;
  lastRefreshJobId?: ObjectId | null;
  lastRefreshAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type CredentialSource = "database" | "environment" | "missing";

/** API and audit shape. Never includes ciphertext or plaintext secrets. */
export interface ProviderConnectionView {
  id: string;
  name: string;
  slug: string;
  description: string;
  adapter: ProviderConnectionAdapter;
  website: string | null;
  apiBaseUrl: string | null;
  modelsUrl: string | null;
  docsUrl: string | null;
  termsUrl: string | null;
  catalogProviderSlug: string | null;
  modelCreatorKeys?: string[];
  status: ProviderConnectionStatus;
  apiKeyConfigured: boolean;
  secretKeyConfigured: boolean;
  credentialSource: CredentialSource;
  lastRefreshJobId: string | null;
  lastRefreshAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderConnectionWrite {
  name: string;
  slug: string;
  description?: string;
  adapter: ProviderConnectionAdapter;
  website?: string | null;
  apiBaseUrl?: string | null;
  modelsUrl?: string | null;
  docsUrl?: string | null;
  termsUrl?: string | null;
  catalogProviderSlug?: string | null;
  modelCreatorKeys?: string[];
  status?: ProviderConnectionStatus;
  /** Omit to leave the stored secret unchanged. Empty string clears it. */
  apiKey?: string | null;
  secretKey?: string | null;
}

export interface ImportRowError {
  index: number;
  slug?: string;
  message: string;
}

export interface ImportProviderConnectionsResult {
  created: string[];
  updated: string[];
  errors: ImportRowError[];
}

export type ProviderSourceImportField = Exclude<keyof ProviderConnectionWrite, "apiKey" | "secretKey">;
export type ProviderSourceImportValue = string | string[] | null;

export interface ProviderSourceImportRow {
  index: number;
  slug: string;
  name: string;
  action: "create" | "update" | "unchanged";
  fingerprint: string;
  changes: Array<{
    field: ProviderSourceImportField;
    before: ProviderSourceImportValue;
    after: ProviderSourceImportValue;
  }>;
}

export interface ProviderSourceImportPreview {
  rows: ProviderSourceImportRow[];
  errors: ImportRowError[];
}

export interface ProviderSourceImportSelection {
  index: number;
  fingerprint: string;
}

export class ProviderConnectionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderConnectionValidationError";
  }
}

export class ProviderConnectionNotFoundError extends Error {
  constructor(id: string) {
    super(`Provider connection "${id}" not found`);
    this.name = "ProviderConnectionNotFoundError";
  }
}

export class ProviderConnectionConflictError extends Error {
  constructor(slug: string) {
    super(`A provider connection with slug "${slug}" already exists`);
    this.name = "ProviderConnectionConflictError";
  }
}

export class ProviderConnectionRevisionConflictError extends Error {
  constructor() {
    super("This provider source changed. Refresh it and try again.");
    this.name = "ProviderConnectionRevisionConflictError";
  }
}

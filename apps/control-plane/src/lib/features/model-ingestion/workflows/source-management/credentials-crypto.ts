import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { providerCredentials } from "../../../../config";
import type { EncryptedSecret } from "./provider-connection.schema";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const KEY_BYTES = 32;

export class ProviderCredentialsKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderCredentialsKeyError";
  }
}

export function loadProviderCredentialsKey(): Buffer {
  const raw = providerCredentials.encryptionKey?.trim();
  if (!raw) {
    throw new ProviderCredentialsKeyError("PROVIDER_CREDENTIALS_KEY is not configured");
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== KEY_BYTES) {
    throw new ProviderCredentialsKeyError(
      "PROVIDER_CREDENTIALS_KEY must be 32 bytes encoded as base64",
    );
  }
  return key;
}

export function encryptSecret(plaintext: string): EncryptedSecret {
  const key = loadProviderCredentialsKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
  };
}

export function decryptSecret(secret: EncryptedSecret): string {
  const key = loadProviderCredentialsKey();
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(secret.iv, "base64"));
  decipher.setAuthTag(Buffer.from(secret.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(secret.ciphertext, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

export function decryptOptional(secret?: EncryptedSecret | null): string | undefined {
  if (!secret?.ciphertext || !secret.iv || !secret.tag) return undefined;
  const value = decryptSecret(secret).trim();
  return value.length > 0 ? value : undefined;
}

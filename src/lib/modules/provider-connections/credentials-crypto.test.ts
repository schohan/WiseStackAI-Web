import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./credentials-crypto";

const original = process.env.PROVIDER_CREDENTIALS_KEY;

beforeEach(() => {
  process.env.PROVIDER_CREDENTIALS_KEY = randomBytes(32).toString("base64");
});

afterEach(() => {
  if (original === undefined) delete process.env.PROVIDER_CREDENTIALS_KEY;
  else process.env.PROVIDER_CREDENTIALS_KEY = original;
});

describe("provider credential encryption", () => {
  it("round-trips a secret and rejects tampered ciphertext", () => {
    const encrypted = encryptSecret("sk-live-secret");
    expect(decryptSecret(encrypted)).toBe("sk-live-secret");
    expect(encrypted.ciphertext).not.toContain("sk-live-secret");

    const tampered = {
      ...encrypted,
      ciphertext: Buffer.from("not-the-secret").toString("base64"),
    };
    expect(() => decryptSecret(tampered)).toThrow();
  });
});

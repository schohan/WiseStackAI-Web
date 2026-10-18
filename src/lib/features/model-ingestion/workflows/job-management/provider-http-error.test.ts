import { describe, expect, it } from "vitest";
import { providerRequestFailureMessage } from "./provider-http-error";

describe("provider request failure messages", () => {
  it("explains a 401 as a bad stored API key when the provider says the auth header is missing", () => {
    const message = providerRequestFailureMessage({
      status: 401,
      body: JSON.stringify({
        error: { message: "Missing Authentication header", code: 401 },
      }),
      during: "verifying the API key",
      url: "https://openrouter.ai/api/v1/key",
    });

    expect(message).toBe(
      "Authentication failed (401) due to a bad API key. The key stored on this provider source was rejected while verifying the API key (https://openrouter.ai/api/v1/key). Update the API key and refresh again.",
    );
    expect(message).not.toContain("Missing Authentication header");
    expect(message).not.toContain("{");
  });

  it("keeps a provider detail that says more than the key was rejected", () => {
    const message = providerRequestFailureMessage({
      status: 401,
      body: JSON.stringify({ error: { message: "This API key has been disabled" } }),
      during: "listing models",
      url: "https://api.example.test/v1/models",
    });

    expect(message).toContain("Authentication failed (401) due to a bad API key");
    expect(message).toContain("Provider said: This API key has been disabled.");
  });

  it("uses the provider sentence for failures that are not an authentication problem", () => {
    const message = providerRequestFailureMessage({
      status: 503,
      body: JSON.stringify({ error: { message: "Catalog is temporarily unavailable" } }),
      during: "listing models",
    });

    expect(message).toBe("Listing models failed (503). Catalog is temporarily unavailable");
  });
});

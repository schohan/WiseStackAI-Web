import { describe, expect, it } from "vitest";
import {
  attachMissingSynthesisCredentials,
  redactApiKeys,
} from "./synthesis-console-credentials";

describe("synthesis console credentials", () => {
  it("attaches the OpenRouter key when the console model has none", async () => {
    const body = await attachMissingSynthesisCredentials(
      { model: { inference_id: "openai/gpt-4o-mini", display_name: "GPT-4o mini" } },
      async () => ({
        adapter: "openrouter",
        apiKey: "sk-or-test",
        apiBaseUrl: "https://openrouter.ai/api/v1",
        source: "database",
      }),
    );
    expect(body.model).toMatchObject({
      inference_id: "openai/gpt-4o-mini",
      display_name: "GPT-4o mini",
      adapter: "openrouter",
      api_key: "sk-or-test",
      api_base_url: "https://openrouter.ai/api/v1",
    });
  });

  it("leaves a key the operator already set", async () => {
    const body = await attachMissingSynthesisCredentials(
      { model: { inference_id: "openai/gpt-4o-mini", api_key: "operator-key" } },
      async () => ({ adapter: "openrouter", apiKey: "sk-or-test", source: "database" }),
    );
    expect((body.model as { api_key: string }).api_key).toBe("operator-key");
  });

  it("redacts keys in the echoed request", () => {
    expect(redactApiKeys({ model: { inference_id: "openai/gpt-4o-mini", api_key: "sk-or-test" } })).toEqual({
      model: { inference_id: "openai/gpt-4o-mini", api_key: "[redacted]" },
    });
  });
});

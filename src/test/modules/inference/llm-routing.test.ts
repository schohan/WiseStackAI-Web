import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ANTHROPIC_MESSAGES_URL,
  CatalogRouter,
  LocalOverrideRouter,
  chatUrl,
  llmRouter,
  nativeModelId,
} from "../../../lib/modules/inference/llm-routing";

afterEach(() => vi.unstubAllEnvs());

describe("llm routing", () => {
  it("keeps OpenRouter ids and strips the vendor for direct providers", () => {
    expect(nativeModelId("acme/alpha")).toBe("acme/alpha");
    expect(nativeModelId("anthropic/claude-x", "anthropic", "anthropic")).toBe("claude-x");
    expect(nativeModelId("meta/llama-3", "openai-compatible")).toBe("llama-3");
    expect(chatUrl("anthropic", "https://a.test/v1/", "x")).toBe("https://a.test/v1/messages");
    expect(chatUrl("openai-compatible", "https://b.test/v1", "x")).toBe("https://b.test/v1/chat/completions");
    expect(chatUrl(undefined, undefined, "https://fallback.test")).toBe("https://fallback.test");
  });

  it("routes catalog models to their provider and keeps OpenRouter host pinning", async () => {
    const router = new CatalogRouter();
    const openrouter = await router.route({ inferenceId: "acme/alpha", apiKey: "k", hostingOnly: ["azure"] });
    expect(openrouter).toMatchObject({ adapter: "openrouter", model: "acme/alpha", hostingOnly: ["azure"], overridden: false });

    const anthropic = await router.route({
      inferenceId: "anthropic/claude-x",
      adapter: "anthropic",
      providerSlug: "anthropic",
      apiKey: "k",
      hostingOnly: ["azure"],
    });
    expect(anthropic).toMatchObject({ adapter: "anthropic", model: "claude-x", url: ANTHROPIC_MESSAGES_URL });
    expect(anthropic.hostingOnly).toBeUndefined();
  });

  it("uses the catalog router without an override and one shared local router with it", () => {
    expect(llmRouter()).toBeInstanceOf(CatalogRouter);
    vi.stubEnv("LLM_OVERRIDE_URL", "http://localhost:11434/v1");
    const local = llmRouter();
    expect(local).toBeInstanceOf(LocalOverrideRouter);
    expect(llmRouter()).toBe(local);
  });

  it("picks the served model, preferring the catalog id, and lists models once", async () => {
    const list = vi.fn(async () => ["nomic-embed", "qwen3", "acme/alpha"]);
    const router = new LocalOverrideRouter("http://localhost:8000/v1/chat/completions", 5_000, list);

    expect(await router.route({ inferenceId: "acme/alpha" })).toMatchObject({
      url: "http://localhost:8000/v1/chat/completions",
      model: "acme/alpha",
      adapter: "openai-compatible",
      timeoutMs: 5_000,
      overridden: true,
    });
    expect((await router.route({ inferenceId: "acme/beta" })).model).toBe("qwen3");
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith("http://localhost:8000/v1", 5_000);
  });

  it("sends the catalog id when the server lists nothing, and asks again next time", async () => {
    const list = vi.fn(async () => [] as string[]);
    const router = new LocalOverrideRouter("http://localhost:8000/v1", 5_000, list);
    expect((await router.route({ inferenceId: "acme/alpha" })).model).toBe("acme/alpha");
    await router.route({ inferenceId: "acme/alpha" });
    expect(list).toHaveBeenCalledTimes(2);
  });
});

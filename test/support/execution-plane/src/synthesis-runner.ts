import type { GoldenSynthesisRequest } from "@contracts";
import type { GoldenDraftSample } from "@contracts";
import type { SynthesisJobRegistry } from "./synthesis-job-registry";
import type { Logger } from "./logger";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Deterministic mock synthesis: generates draft goldens from provided contexts.
 */
export async function runMockSynthesis(input: {
  payload: GoldenSynthesisRequest;
  registry: SynthesisJobRegistry;
  abortSignal: AbortSignal;
  logger: Logger;
}): Promise<void> {
  const { payload, registry, abortSignal, logger } = input;
  const jobId = payload.job_id;
  const maxPerContext = payload.options?.max_goldens_per_context ?? 2;
  const includeExpected = payload.options?.include_expected_output ?? true;

  const contexts =
    payload.mode === "from_contexts"
      ? (payload.contexts ?? [])
      : (payload.documents ?? []).map((doc) => [
          `Content extracted from ${doc.original_name}.`,
          `Additional context from ${doc.original_name}.`,
        ]);

  if (contexts.length === 0) {
    registry.setStatus(jobId, "failed", {
      progress: 1,
      completedAt: Date.now(),
      errorMessage: "No contexts or documents provided",
    });
    return;
  }

  try {
    registry.setStatus(jobId, "parsing", { progress: 0.1, message: "Parsing sources" });
    await sleep(80);
    if (abortSignal.aborted) {
      registry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
      return;
    }

    registry.setStatus(jobId, "generating", {
      progress: 0.4,
      message: "Generating goldens",
    });
    await sleep(120);
    if (abortSignal.aborted) {
      registry.setStatus(jobId, "cancelled", { completedAt: Date.now() });
      return;
    }

    const sourceFiles = payload.options?.source_files ?? [];
    const draftSamples: GoldenDraftSample[] = [];

    for (let i = 0; i < contexts.length; i++) {
      const ctx = contexts[i];
      const sourceFile =
        sourceFiles[i] ??
        payload.documents?.[i]?.original_name ??
        `context-${i + 1}`;
      const excerpt = ctx[0]?.slice(0, 80) ?? "general knowledge";

      for (let g = 0; g < maxPerContext; g++) {
        draftSamples.push({
          input: `What can you tell me about: ${excerpt}? (golden ${g + 1})`,
          expected_output: includeExpected
            ? `Based on the provided context, here is answer ${g + 1} about ${excerpt}.`
            : "",
          context: ctx,
          source_file: sourceFile,
        });
      }
    }

    registry.setStatus(jobId, "ready_for_review", {
      progress: 1,
      completedAt: Date.now(),
      draftSamples,
      message: `Generated ${draftSamples.length} draft goldens`,
    });
    logger.info({ count: draftSamples.length }, "mock synthesis complete");
  } catch (err) {
    registry.setStatus(jobId, "failed", {
      progress: 1,
      completedAt: Date.now(),
      errorMessage: (err as Error).message,
    });
    logger.error({ err: (err as Error).message }, "mock synthesis failed");
  }
}

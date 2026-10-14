import { z } from "zod";
import { ContractValidationError, parseEvalRunRequest } from "@contracts";
import type { EvalSubmitPayload, ModelMeta } from "./result-generator";

const ModelIdsSchema = z.array(z.string().min(1)).min(1);

export function parseEvalSubmitPayload(body: unknown): EvalSubmitPayload {
  const extra = body as Record<string, unknown>;
  const base = parseEvalRunRequest({
    run_id: extra.run_id,
    dataset: extra.dataset,
    agent_config: extra.agent_config,
    eval_config: extra.eval_config,
  });

  const modelIdsResult = ModelIdsSchema.safeParse(extra.model_ids);
  if (!modelIdsResult.success) {
    throw new ContractValidationError("EvalSubmitPayload", modelIdsResult.error, body);
  }
  const modelIds = modelIdsResult.data;

  const runsPerSample = extra.runs_per_sample;
  const runs =
    typeof runsPerSample === "number" && Number.isInteger(runsPerSample) && runsPerSample >= 1
      ? runsPerSample
      : 1;

  let models: ModelMeta[] | undefined;
  if (Array.isArray(extra.models)) {
    models = extra.models.map((m) => {
      const row = m as Record<string, unknown>;
      return {
        model_id: String(row.model_id ?? ""),
        display_name: String(row.display_name ?? row.model_id ?? ""),
        provider_id: String(row.provider_id ?? base.agent_config.provider_id),
        pricing: row.pricing as ModelMeta["pricing"] | undefined,
        latency_p50_ms:
          typeof row.latency_p50_ms === "number" ? row.latency_p50_ms : undefined,
        api_base_url: typeof row.api_base_url === "string" ? row.api_base_url : undefined,
        api_key: typeof row.api_key === "string" ? row.api_key : undefined,
        adapter: typeof row.adapter === "string" ? row.adapter : undefined,
      };
    });
  }

  return {
    ...base,
    model_ids: modelIds as string[],
    runs_per_sample: runs,
    models,
  };
}

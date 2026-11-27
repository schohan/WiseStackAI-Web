import type { GeneratedAsset } from "./generated-output";
import type { ProviderUsage } from "./provider-usage";

export interface QuickPromptOutput {
  text?: string;
  assets?: GeneratedAsset[];
  error?: string;
  latencyMs?: number;
  tokenCount?: number;
  usage?: ProviderUsage;
}

export interface QuickPromptRecord {
  _id: string;
  inferenceId: string;
  displayName: string;
  providerSlug: string;
  prompt: string;
  promptProvenance?: string | null;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  output?: QuickPromptOutput;
  creditsEstimated: number;
  creditsCharged: number;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
}

export const QUICK_PROMPT_CREDIT_COST = 1;

export async function fetchQuickPromptEstimate(orgId: string): Promise<{
  creditsEstimated: number;
  balance: number;
  sufficient: boolean;
}> {
  const res = await fetch(`/api/orgs/${orgId}/quick-prompts`);
  const data = (await res.json().catch(() => ({}))) as {
    creditsEstimated?: number;
    balance?: number;
    sufficient?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error ?? "Failed to load credit balance");
  }
  return {
    creditsEstimated: data.creditsEstimated ?? QUICK_PROMPT_CREDIT_COST,
    balance: data.balance ?? 0,
    sufficient: data.sufficient ?? false,
  };
}

export async function createQuickPrompt(
  orgId: string,
  input: {
    inferenceId: string;
    prompt: string;
    promptTemplateId?: string;
    teamId?: string;
    projectId?: string;
    workspaceId?: string;
  },
): Promise<QuickPromptRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-prompts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    run?: QuickPromptRecord;
    error?: string;
  };
  if (!res.ok || !data.run) {
    throw new Error(data.error ?? "Failed to run prompt");
  }
  return data.run;
}

export async function fetchQuickPrompt(
  orgId: string,
  runId: string,
): Promise<QuickPromptRecord> {
  const res = await fetch(`/api/orgs/${orgId}/quick-prompts/${runId}`);
  const data = (await res.json().catch(() => ({}))) as {
    run?: QuickPromptRecord;
    error?: string;
  };
  if (!res.ok || !data.run) {
    throw new Error(data.error ?? "Failed to load prompt result");
  }
  return data.run;
}

export function quickPromptIsActive(status: QuickPromptRecord["status"]): boolean {
  return status === "queued" || status === "running";
}

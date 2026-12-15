const creatorLabels = new Map([
  ["amazon", "Amazon"],
  ["ai21", "AI21"],
  ["deepseek", "DeepSeek"],
  ["meta-llama", "Meta Llama"],
  ["mistralai", "Mistral AI"],
  ["openai", "OpenAI"],
  ["x-ai", "xAI"],
]);

export function modelCreatorLabel(prefix: string, configuredName?: string): string {
  return creatorLabels.get(prefix) ?? (configuredName?.trim() || prefix
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" "));
}

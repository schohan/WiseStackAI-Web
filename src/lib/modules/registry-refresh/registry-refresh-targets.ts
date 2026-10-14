import type { ProviderConnectionAdapter, ProviderConnectionDocument } from "../provider-connections/provider-connection.schema";
import { connectionApiKey } from "../provider-connections/resolve-credentials";
import { artificialAnalysis } from "../../config";
import type { RegistryRefreshSource } from "./registry-refresh.schema";

const REFRESH_ADAPTER_ORDER: Record<ProviderConnectionAdapter, number> = {
  openrouter: 0,
  "openai-compatible": 1,
  anthropic: 1,
  "artificial-analysis": 2,
};

/** OpenRouter first so its catalog exists before enrichment. Direct hosts follow. */
export function sortRefreshConnections(
  connections: ProviderConnectionDocument[],
): ProviderConnectionDocument[] {
  return [...connections].sort((a, b) => {
    const order = REFRESH_ADAPTER_ORDER[a.adapter] - REFRESH_ADAPTER_ORDER[b.adapter];
    if (order !== 0) return order;
    return a.name.localeCompare(b.name);
  });
}

export function sourcesForConnections(
  connections: ProviderConnectionDocument[],
): RegistryRefreshSource[] {
  const sources: RegistryRefreshSource[] = [];
  for (const connection of connections) {
    if (!sources.includes(connection.adapter)) sources.push(connection.adapter);
  }
  return sources;
}

export function refreshKeyMissing(connection: ProviderConnectionDocument): boolean {
  if (connectionApiKey(connection)) return false;
  if (connection.adapter === "artificial-analysis" && artificialAnalysis.apiKey) return false;
  return true;
}

export function refreshKeyMissingMessage(connection: ProviderConnectionDocument): string {
  if (connection.adapter === "openrouter") {
    return `${connection.name} needs an API key stored on the provider source. OpenRouter refresh does not read OPENROUTER_API_KEY from the environment.`;
  }
  return `${connection.name} needs an API key stored on the provider source.`;
}

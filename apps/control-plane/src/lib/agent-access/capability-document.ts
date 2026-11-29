import { createHash } from "node:crypto";
import { listCapabilities } from "./catalog";

export interface PublicCapability {
  id: string;
  summary: string;
  permission: string;
  mcpTool: string;
  rest: { method: string; path: string };
  completion: "sync" | "poll";
}

export function capabilityDocument(): { capabilities: PublicCapability[] } {
  return {
    capabilities: listCapabilities().map((entry) => ({
      id: entry.id,
      summary: entry.summary,
      permission: entry.permission,
      mcpTool: entry.mcpTool,
      rest: entry.rest,
      completion: entry.completion,
    })),
  };
}

/** Canonical JSON bytes served at /.well-known/wisestack-capabilities.json. */
export function capabilityDocumentJson(): string {
  return JSON.stringify(capabilityDocument());
}

export function hashCapabilityDocument(): string {
  return createHash("sha256").update(capabilityDocumentJson()).digest("hex");
}

export function agentCard(origin: string) {
  const base = origin.replace(/\/$/, "");
  return {
    name: "WiseStack",
    description:
      "Find cheaper models, run a Quick Compare, run a benchmark, and read organization billing.",
    version: "1.0.0",
    supportedInterfaces: [
      {
        url: `${base}/api/mcp`,
        protocolBinding: "JSONRPC",
        protocolVersion: "2025-03-26",
      },
      {
        url: `${base}/api/a2a`,
        protocolBinding: "JSONRPC",
        protocolVersion: "1.0",
      },
    ],
    skills: [
      {
        id: "find-cheap-models",
        name: "Find cheap models",
        description: "Rank models in a scoring category by cost and score.",
      },
      {
        id: "run-quick-compare",
        name: "Run Quick Compare",
        description: "Bake off a prompt against the top models and record a winner.",
      },
      {
        id: "run-benchmark",
        name: "Run benchmark",
        description: "Create and run a benchmark against a golden dataset.",
      },
      {
        id: "billing",
        name: "Billing",
        description: "Read credits, spend, and plan, and open the invoice portal.",
      },
    ],
    securitySchemes: {
      bearer: {
        type: "http",
        scheme: "bearer",
        description: "Organization API key with the wsk_ prefix.",
      },
    },
    securityRequirements: [{ bearer: [] }],
  };
}

export const AGENT_CARD_LINK =
  '</.well-known/agent-card.json>; rel="service-desc"; type="application/json"';

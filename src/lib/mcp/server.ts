import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Db } from "mongodb";
import { listCapabilities, type Capability, type CapabilityInput } from "../agent-access/catalog";
import { requireMachineAccess } from "../middleware/rbac";
import type { ApiKeyAuthSession } from "../middleware/auth";
import {
  executeTool,
  type ToolActor,
  type ToolServices,
} from "./execute-tool";

function zodFor(input: CapabilityInput): z.ZodTypeAny {
  let schema: z.ZodTypeAny;
  switch (input.type) {
    case "number":
      schema = z.number();
      break;
    case "boolean":
      schema = z.boolean();
      break;
    case "string[]":
      schema = z.array(z.string());
      break;
    default:
      schema = z.string();
  }
  schema = schema.describe(input.description);
  return input.required ? schema : schema.optional();
}

function inputShape(entry: Capability): Record<string, z.ZodTypeAny> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const input of entry.inputs) {
    shape[input.name] = zodFor(input);
  }
  return shape;
}

export function createWiseStackMcpServer(
  db: Db,
  actor: ToolActor,
  session: ApiKeyAuthSession,
  services?: ToolServices,
): McpServer {
  const server = new McpServer({ name: "wisestack", version: "1.0.0" });
  for (const entry of listCapabilities()) {
    server.registerTool(
      entry.mcpTool,
      {
        description: entry.summary,
        inputSchema: inputShape(entry),
      },
      async (args) => {
        const denied = await requireMachineAccess(
          db,
          session,
          actor.orgId,
          entry.permission,
          actor.headers,
        );
        if (denied) {
          const body = (await denied.json()) as { code?: string; error?: string };
          return {
            isError: true,
            content: [{ type: "text", text: JSON.stringify(body) }],
          };
        }
        const result = await executeTool(
          db,
          actor,
          entry.mcpTool,
          args as Record<string, unknown>,
          services,
        );
        const text = JSON.stringify(result.ok ? result.data : { code: result.code, error: result.message });
        return {
          isError: !result.ok,
          content: [{ type: "text", text }],
        };
      },
    );
  }
  return server;
}

export async function handleMcpTransport(
  request: Request,
  db: Db,
  actor: ToolActor,
  session: ApiKeyAuthSession,
  services?: ToolServices,
): Promise<Response> {
  const server = createWiseStackMcpServer(db, actor, session, services);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

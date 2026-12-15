---
title: MCP overview
description: Connect a Streamable HTTP client to the WiseStack MCP server.
order: 4
section: guides
draft: false
---

Configure these two settings in your Streamable HTTP MCP client.

- Set the **server URL** to your WiseStack instance’s origin followed by `/api/mcp`. For a local instance on port 4321, use `http://localhost:4321/api/mcp`.
- Set the **authorization header** to `Authorization: Bearer wsk_...`, substituting your full API key.

For direct JSON-RPC requests, use POST with `Content-Type: application/json` and `Accept: application/json, text/event-stream`.

## Polling

`run_quick_compare` and `run_evaluation` return an ID and a non-terminal status. Use that ID to check progress in separate requests.

- For a **Quick Compare run**, call `get_quick_compare` until the match is `completed`, `failed`, or `cancelled`.
- For an **evaluation**, call `get_evaluation` to check progress. Use `get_evaluation_results` to check results once the evaluation finishes.

Each tool has its own page under MCP in the sidebar, with inputs and a `tools/call` example.

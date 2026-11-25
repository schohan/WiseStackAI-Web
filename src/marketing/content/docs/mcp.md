---
title: MCP overview
description: Connect a Streamable HTTP client to the WiseStack MCP server.
order: 4
section: guides
draft: false
---

Use a Streamable HTTP MCP client. Set its remote server URL to your WiseStack instance’s origin followed by `/api/mcp`, and configure the header `Authorization: Bearer wsk_...`. A local instance on port 4321 uses `http://localhost:4321/api/mcp`.

For direct JSON-RPC requests, use POST with `Content-Type: application/json` and `Accept: application/json, text/event-stream`.

## Polling

`run_model_matcher` and `run_evaluation` return an id and a non-terminal status. Call `get_model_matcher` or `get_evaluation` in separate requests. Matches can finish as `completed`, `failed`, or `cancelled`. Evaluations can also be checked with `get_evaluation_results` once finished.

Each tool has its own page under MCP in the sidebar, with inputs and a `tools/call` example.

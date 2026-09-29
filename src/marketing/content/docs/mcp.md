---
title: MCP overview
description: Connect Cursor or Claude to the WiseStack MCP server.
order: 4
section: guides
draft: false
---

The server speaks stateless Streamable HTTP at `POST /api/mcp`. Each request is one JSON-RPC message. Send `Authorization: Bearer wsk_...`.

## Cursor

Add a remote MCP server with the URL `https://app.example.com/api/mcp` and the bearer header set to your key.

## Claude

Use a remote MCP connector pointed at the same URL, with the same bearer header.

## Polling

`run_model_matcher` and `run_evaluation` return an id and a non-terminal status. Call `get_model_matcher` or `get_evaluation` until the status is `completed`, `failed`, or `cancelled`. The connection does not stay open for the run.

Each tool has its own page under MCP in the sidebar, with inputs and a `tools/call` example.

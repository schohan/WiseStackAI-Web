---
title: Quickstart
description: Create an API key and rank models with MCP or curl.
order: 1
section: guides
draft: false
---

Create an organization API key, then rank models in the text generation category.

## Create a key

1. In the app, go to **Settings → Integrations**.
2. Create an API key with the `modelMatcher.read` permission.
3. Copy the key when it appears. It starts with `wsk_`.

API access is enabled by default on paid plans.

## Call MCP

Configure a Streamable HTTP MCP client with the `/api/mcp` URL on your WiseStack instance and the header `Authorization: Bearer wsk_...`.

After the client connects, call `find_cheap_models` with the request below.

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "find_cheap_models",
    "arguments": { "categoryId": "text-generation", "topN": 5 }
  }
}
```

This ranking returns immediately. For live runs, use the polling instructions in the [MCP overview](/docs/mcp).

## Call REST

Use the organization ID associated with the key. The REST preview also requires Model Matcher to be enabled for that organization.

```bash
# Set WISESTACK_URL to your WiseStack origin, ORG_ID to your organization ID,
# and WISESTACK_KEY to your API key.
curl -sS "${WISESTACK_URL}/api/orgs/${ORG_ID}/model-matcher/preview?category=text-generation&topN=5" \
  -H "Authorization: Bearer ${WISESTACK_KEY}" \
  -H "Accept: application/json"
```

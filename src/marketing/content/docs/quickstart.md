---
title: Quickstart
description: Create an API key and rank models with MCP or curl.
order: 1
section: guides
draft: false
---

Create an organization API key, then call `find_cheap_models`. The same operation is an MCP tool and a REST request. The organization id is the one stored on the key.

## Create a key

In the app, open the organization settings and create a key with `modelMatcher.read`. The full key is shown once and starts with `wsk_`. API access is available on paid plans (`enableApiAccess`).

## Call MCP

Send the request to `POST /api/mcp` with `Authorization: Bearer wsk_...`.

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "find_cheap_models",
    "arguments": { "categoryId": "chat", "topN": 5 }
  }
}
```

Matcher and evaluation runs return an id. Call `get_model_matcher` or `get_evaluation` until the status is completed or failed.

## Call REST

```bash
curl -sS "https://app.example.com/api/orgs/org_123/model-matcher/preview?categoryId=chat&topN=5" \
  -H "Authorization: Bearer wsk_your_key" \
  -H "Accept: application/json"
```

Replace `org_123` with the key's organization id. A different organization id is rejected.

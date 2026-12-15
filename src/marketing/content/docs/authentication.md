---
title: Authentication
description: How organization API keys authorize MCP and REST calls.
order: 2
section: guides
draft: false
---

Machine clients authenticate with an organization API key in the `Authorization` header.

```http
Authorization: Bearer <API_KEY>
```

Replace `<API_KEY>` with the full key, which starts with `wsk_` followed by 32 hexadecimal characters. See the [Quickstart](/docs/quickstart#create-a-key) for instructions on creating a key.

MCP and A2A require an API key. The web app uses browser session cookies.

## One organization per key

Each key belongs to one organization. The way you specify that organization depends on the API.

- For **REST**, use the key's organization ID for `:orgId` in the request path.
- For **MCP**, WiseStack gets the organization ID from the key.

## Permissions

Both conditions must be met for a call to succeed.

- The API key includes the permission required by the operation.
- The person who created the key still holds that permission in the organization.

Organization routes reject attempts to create a key with `scope: system`.

## Plan flag

The `enableApiAccess` flag is off by default on Free plans and on by default on paid plans.

If the flag is off for the key's organization, the request returns `403` with `API_ACCESS_DISABLED`.

## 401 and 403

### 401 Unauthorized

The request has a missing, revoked, expired, or unknown key.

```json
{
  "error": "Unauthorized",
  "code": "AUTH_REQUIRED"
}
```

### 403 Forbidden

The organization in the REST path differs from the organization that owns the key.

```json
{
  "error": "API key is not valid for this organization",
  "code": "ORG_MISMATCH"
}
```

The key lacks the permission required by the operation.

```json
{
  "error": "API key does not include this permission",
  "code": "KEY_PERMISSION_DENIED"
}
```

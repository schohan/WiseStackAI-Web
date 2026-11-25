---
title: Authentication
description: How organization API keys authorize MCP and REST calls.
order: 2
section: guides
draft: false
---

Machine clients send `Authorization: Bearer wsk_` plus 32 hex characters. Browser session cookies are for the web app. MCP and A2A require a key.

## One organization per key

The key is created inside one organization. Every call uses that organization. REST paths still include `:orgId`, and it must match the key. MCP tools do not take an organization id.

## Permissions

A call is allowed only when the permission is on the key and the person who created the key still has that permission in the organization. A key cannot grant a permission its creator does not hold. Creating a key with `scope: system` on an organization route is rejected.

## Plan flag

By default, `enableApiAccess` is off on Free and on for paid plans. A key for an organization with the flag off receives `403` and `API_ACCESS_DISABLED`.

## 401 and 403

A missing, revoked, expired, or unknown key returns:

```json
{ "error": "Unauthorized", "code": "AUTH_REQUIRED" }
```

A key used on another organization returns:

```json
{ "error": "API key is not valid for this organization", "code": "ORG_MISMATCH" }
```

A key that does not list the permission returns:

```json
{ "error": "API key does not include this permission", "code": "KEY_PERMISSION_DENIED" }
```

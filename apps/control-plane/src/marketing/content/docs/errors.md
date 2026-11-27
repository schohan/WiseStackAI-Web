---
title: Errors
description: Error codes shared by MCP tools and REST.
order: 3
section: guides
draft: false
---

- **REST** returns an HTTP status and includes the error code in the JSON response body.
- **MCP** returns the same error code in the tool result with `isError: true`.

## Insufficient credits

A matcher or evaluation run that the balance cannot cover:

```json
{
  "error": "Insufficient credits: balance 0, required 12.",
  "code": "INSUFFICIENT_CREDITS"
}
```

REST status is `402`. Call the estimate operation before a run.

## Validation

A missing field or an unknown category:

```json
{ "error": "categoryId is required", "code": "VALIDATION_ERROR" }
```

## Feature disabled

Model matcher is off for the organization:

```json
{ "error": "Model Matcher is not enabled for this organization", "code": "FEATURE_DISABLED" }
```

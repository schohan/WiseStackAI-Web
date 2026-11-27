# Cross-service TypeScript contracts

This module contains hand-maintained Zod validators and inferred TypeScript types for payloads shared with the Python Execution Plane. It covers evaluation requests, results, callbacks, and trace data, plus golden synthesis and Model Matcher payloads.

The individual modules define schemas, types, and parsing helpers. Throwing parsers use `ContractValidationError` to report validation failures. `index.ts` re-exports the module's public bindings.

When changing a payload, follow the [shared contract update workflow](../../../../../../contracts/README.md). The JSON Schema checksum verifies the schema files against their manifest. Cross-service compatibility also depends on the Zod validators, the Python Pydantic models, and validation in individual HTTP clients and handlers.

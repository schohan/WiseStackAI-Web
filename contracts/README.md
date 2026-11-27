# Shared API contracts

These JSON Schemas document the payloads exchanged between the Astro Control Plane and the Python Execution Plane. Both services live in this repository and deploy independently.

- [Schema inventory](design.md)
- [TypeScript and Zod bindings](../apps/control-plane/src/lib/modules/cross-service-contracts/)
- [Python and Pydantic bindings](../apps/execution-plane/app/contracts/schemas.py)

## Updating a contract

1. Update the JSON Schema and the corresponding TypeScript and Python validators in the same change. Check the relevant HTTP clients and handlers for additional request or response validation.
2. Bump the major version in the schema's `$id` for a breaking change.
3. Regenerate the checksum manifest and run the check from the repository root.

   ```bash
   shasum -a 256 contracts/*.schema.json | LC_ALL=C sort > contracts/.checksums.txt
   pnpm test:contracts
   ```

4. Run the affected web and Execution Plane tests. See the [Python maintainer guide](../apps/execution-plane/docs/maintaining.md) for service setup and testing.

The checksum check verifies the schema files against the manifest. Runtime validators are maintained by hand, so changes to shared payloads require checking compatibility on both sides. The optional Python generator creates a separate file that the running service does not import.

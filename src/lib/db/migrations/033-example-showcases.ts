import type { Db } from "mongodb";
import { EXAMPLE_SHOWCASES_COLLECTION } from "../../features/examples/example-showcase.schema.js";
import type { Migration } from "../migration-runner.js";

export const migration033ExampleShowcases: Migration = {
  name: "example-showcases",
  version: 33,
  async up(db: Db): Promise<void> {
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).createIndex(
      { key: 1 },
      { unique: true, name: "exampleShowcase_key_unique" },
    );
  },
};

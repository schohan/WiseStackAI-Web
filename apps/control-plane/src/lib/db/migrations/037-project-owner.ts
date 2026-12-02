import type { Db } from "mongodb";
import { PROJECTS_COLLECTION } from "../../modules/projects/project.schema.js";
import type { Migration } from "../migration-runner.js";

/** Projects get an explicit owner, starting as their creator. */
export const migration037ProjectOwner: Migration = {
  name: "project-owner",
  version: 37,
  async up(db: Db): Promise<void> {
    const projects = db.collection(PROJECTS_COLLECTION);
    await projects.updateMany(
      { projectKind: "project", ownerId: { $exists: false } },
      [{ $set: { ownerId: "$createdBy" } }],
    );
    await projects.createIndex({ organizationId: 1, ownerId: 1 });
  },
};

import type { Db, ObjectId } from "mongodb";
import { isPassMark, resolvePassMark, type PassMark, type PassMarkLevels } from "../../pass-mark";
import { createAuditEntry } from "../audit/audit.helper";
import { AuditLogRepository } from "../audit/audit.repository";
import { ORGANIZATIONS_COLLECTION } from "../organization/organization.schema";
import { PROJECTS_COLLECTION, type ProjectDocument } from "./project.schema";

/** Stored at `organizations.settings.governance.passMark` and `projects.passMark`; absent means "follow the level above". */
const ORG_FIELD = "settings.governance.passMark";

interface ChangeContext {
  actorId: ObjectId;
  headers: Headers;
}

const stored = (value: unknown): number | null => (isPassMark(value) ? value : null);

export async function getOrgPassMark(db: Db, orgId: ObjectId): Promise<number | null> {
  const org = await db
    .collection<{ _id: ObjectId; settings?: { governance?: { passMark?: number } } }>(ORGANIZATIONS_COLLECTION)
    .findOne({ _id: orgId }, { projection: { [ORG_FIELD]: 1 } });
  return stored(org?.settings?.governance?.passMark);
}

export async function getPassMarkLevels(db: Db, orgId: ObjectId, projectId: ObjectId | null | undefined): Promise<PassMarkLevels> {
  const [organization, project] = await Promise.all([
    getOrgPassMark(db, orgId),
    projectId
      ? db.collection<ProjectDocument>(PROJECTS_COLLECTION).findOne({ _id: projectId, organizationId: orgId }, { projection: { passMark: 1 } })
      : null,
  ]);
  return { organization, project: stored(project?.passMark) };
}

/** The mark that applies to a project's results. */
export async function getPassMark(db: Db, orgId: ObjectId, projectId: ObjectId | null | undefined): Promise<PassMark> {
  return resolvePassMark(await getPassMarkLevels(db, orgId, projectId));
}

export async function setOrgPassMark(db: Db, orgId: ObjectId, percent: number | null, ctx: ChangeContext): Promise<void> {
  const before = await getOrgPassMark(db, orgId);
  if (before === percent) return;
  await db
    .collection(ORGANIZATIONS_COLLECTION)
    .updateOne({ _id: orgId }, percent === null
      ? { $unset: { [ORG_FIELD]: "" }, $set: { updatedAt: new Date() } }
      : { $set: { [ORG_FIELD]: percent, updatedAt: new Date() } });
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "org.pass_mark_update",
      resourceType: "organization",
      resourceId: orgId,
      before: { passMark: before },
      after: { passMark: percent },
      headers: ctx.headers,
    }),
  );
}

export async function setProjectPassMark(db: Db, project: ProjectDocument, percent: number | null, ctx: ChangeContext): Promise<void> {
  const before = stored(project.passMark);
  if (before === percent) return;
  await db
    .collection<ProjectDocument>(PROJECTS_COLLECTION)
    .updateOne({ _id: project._id, organizationId: project.organizationId }, percent === null
      ? { $unset: { passMark: "" }, $set: { updatedAt: new Date() } }
      : { $set: { passMark: percent, updatedAt: new Date() } });
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: project.organizationId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "project.pass_mark_update",
      resourceType: "project",
      resourceId: project._id,
      before: { passMark: before },
      after: { passMark: percent },
      headers: ctx.headers,
    }),
  );
}

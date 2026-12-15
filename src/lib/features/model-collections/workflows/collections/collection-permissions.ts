import type { PermissionKey } from "../../../../modules/rbac/rbac.schema";

/** Anyone who can browse or manage projects can work with model collections. */
export const COLLECTION_READ_PERMISSIONS: PermissionKey[] = [
  "collection.read",
  "project.read",
  "model.browse",
];

export const COLLECTION_CREATE_PERMISSIONS: PermissionKey[] = [
  "collection.create",
  "project.create",
];

export const COLLECTION_UPDATE_PERMISSIONS: PermissionKey[] = [
  "collection.update",
  "project.update",
];

export const COLLECTION_DELETE_PERMISSIONS: PermissionKey[] = [
  "collection.delete",
  "project.delete",
];

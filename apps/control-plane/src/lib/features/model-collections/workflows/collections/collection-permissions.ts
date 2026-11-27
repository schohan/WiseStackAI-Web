import type { PermissionKey } from "../../../../modules/rbac/rbac.schema";

/** Anyone who can browse or manage presets can work with model collections. */
export const COLLECTION_READ_PERMISSIONS: PermissionKey[] = [
  "collection.read",
  "preset.read",
  "model.browse",
];

export const COLLECTION_CREATE_PERMISSIONS: PermissionKey[] = [
  "collection.create",
  "preset.create",
];

export const COLLECTION_UPDATE_PERMISSIONS: PermissionKey[] = [
  "collection.update",
  "preset.update",
];

export const COLLECTION_DELETE_PERMISSIONS: PermissionKey[] = [
  "collection.delete",
  "preset.delete",
];

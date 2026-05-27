import { ObjectId } from "mongodb";
import type { ModelCollectionDocument } from "./model-collection.schema";

export function canAccessModelCollection(
  collection: ModelCollectionDocument,
  userId: ObjectId,
): boolean {
  if (collection.visibility === "private") {
    const createdBy =
      collection.createdBy instanceof ObjectId
        ? collection.createdBy
        : new ObjectId(String(collection.createdBy));
    return createdBy.equals(userId);
  }
  return true;
}

import type { ObjectId } from "mongodb";

export const MODEL_COLLECTIONS_COLLECTION = "modelCollections";

export type ModelCollectionVisibility = "private" | "team" | "org";

export interface ModelCollectionDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  /** Null for org-wide collections. */
  teamId: ObjectId | null;
  name: string;
  description?: string;
  /** Inference catalog ids (e.g. `openai/gpt-4o`). */
  inferenceIds: string[];
  /** Org registry `models` ids when linked from catalog (for evaluations). */
  modelIds?: string[];
  /** Unguessable token for team share links. */
  shareToken?: string;
  visibility: ModelCollectionVisibility;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateModelCollectionInput {
  teamId?: string | null;
  name: string;
  description?: string;
  inferenceIds?: string[];
  modelIds?: string[];
  visibility?: ModelCollectionVisibility;
}

export interface UpdateModelCollectionInput {
  name?: string;
  description?: string;
  inferenceIds?: string[];
  modelIds?: string[];
  visibility?: ModelCollectionVisibility;
  teamId?: string | null;
  /** Merged with existing inferenceIds (deduped). */
  addInferenceIds?: string[];
  addModelIds?: string[];
  /** Removed from collection if present. */
  removeInferenceIds?: string[];
  removeModelIds?: string[];
  shareToken?: string;
}

export class ModelCollectionNotFoundError extends Error {
  constructor(id: string) {
    super(`Model collection "${id}" not found`);
    this.name = "ModelCollectionNotFoundError";
  }
}

export class ModelCollectionNameConflictError extends Error {
  constructor(name: string) {
    super(`A collection named "${name}" already exists in this scope`);
    this.name = "ModelCollectionNameConflictError";
  }
}

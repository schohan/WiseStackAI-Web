import { pausedProjectIds } from "../../../../modules/projects/project-activity";
import type { Db, ObjectId } from "mongodb";
import {
  INFERENCE_MODELS_COLLECTION,
  type InferenceModelDocument,
} from "../../../model-registry/workflows/catalog/inference-model.schema";
import {
  capabilitiesFromInferenceDoc,
  inferenceModelReadsImages,
  openRouterIdOf,
  unwrapInferenceDocument,
} from "../../../model-registry/workflows/catalog/inference-registry.service";
import { SCORING_CATEGORIES } from "../../../model-scoring/workflows/scoring/model-scoring.schema";
import { modelsOutsideOrgAccess } from "../../../../modules/model-access/model-access";
import {
  QUICK_COMPARES_COLLECTION,
  type QuickCompareDocument,
} from "../../../quick-compare/workflows/quick-compare/quick-compare.schema";
import { createAlert } from "../watch/drift-scanner";
import { getDriftAccess } from "../watch/drift-access";
import { DriftRepository } from "../watch/drift.repository";
import { blendedPrice } from "../../../model-registry/workflows/catalog/model-pricing";
import { matchNewModels, type NewModelCandidate } from "./new-model-match";
import {
  DRIFT_PROMPT_WATCHES_COLLECTION,
  type FoundNewModel,
  type PromptWatchDocument,
} from "./prompt-watch.schema";

/** The most new models one scan reads from the registry. */
const MAX_CANDIDATES = 500;
/** The most found models a watch keeps waiting for the member. */
const MAX_FOUND = 20;

export interface NewModelScanResult {
  watchesScanned: number;
  alertsCreated: number;
}

function candidateFrom(raw: InferenceModelDocument): NewModelCandidate {
  const doc = unwrapInferenceDocument(raw);
  const row = doc as Record<string, unknown>;
  const inferenceId = openRouterIdOf(doc);
  return {
    inferenceId,
    displayName: typeof row.name === "string" && row.name.trim() ? row.name : inferenceId,
    providerSlug: typeof row.providerSlug === "string" ? row.providerSlug : inferenceId.split("/")[0] ?? "",
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(0),
    status: typeof row.status === "string" ? row.status : "",
    capabilities: capabilitiesFromInferenceDoc(doc),
    readsImages: inferenceModelReadsImages(doc),
    price: blendedPrice(row.pricing),
  };
}

/**
 * Reports new registry models to every model choice watch of an org that watches for them. Called
 * from the org's due drift scan. Free: it reads the registry and raises at most one `new_model`
 * alert per watch, listing every new match. Each model is reported once per watch.
 */
export async function scanNewModelsForPromptWatches(db: Db, organizationId: ObjectId): Promise<NewModelScanResult> {
  const result: NewModelScanResult = { watchesScanned: 0, alertsCreated: 0 };
  if (!(await getDriftAccess(db, organizationId)).featureEnabled) return result;
  const all = await db
    .collection<PromptWatchDocument>(DRIFT_PROMPT_WATCHES_COLLECTION)
    .find({ organizationId, "newModels.enabled": true })
    .limit(500)
    .toArray();
  const paused = await pausedProjectIds(db, organizationId, all.map((watch) => watch.projectId));
  const watches = all.filter((watch) => !paused.has(watch.projectId.toString()));
  if (watches.length === 0) return result;

  const earliest = new Date(Math.min(...watches.map((watch) => watch.newModels!.since.getTime())));
  const registry = db.collection<InferenceModelDocument>(INFERENCE_MODELS_COLLECTION);
  const fresh = (await registry.find({ createdAt: { $gt: earliest }, status: "active" }).limit(MAX_CANDIDATES).toArray())
    .map(candidateFrom)
    .filter((candidate) => candidate.inferenceId);
  const outside = new Set(
    (await modelsOutsideOrgAccess(db, organizationId, { by: "inferenceId", ids: fresh.map((row) => row.inferenceId) }))
      .map((row) => row.id),
  );
  const allowed = fresh.filter((candidate) => !outside.has(candidate.inferenceId));

  const repo = new DriftRepository(db, organizationId);
  const config = await repo.getConfig();
  for (const watch of watches) {
    result.watchesScanned += 1;
    const now = new Date();
    const trial = await db
      .collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION)
      .findOne({ _id: watch.quickCompareId, organizationId }, { projection: { categoryId: 1 } });
    const chosenDoc = await registry.findOne({ id: watch.model.inferenceId });
    const chosenPrice = chosenDoc ? blendedPrice((unwrapInferenceDocument(chosenDoc) as Record<string, unknown>).pricing) : null;
    const category = SCORING_CATEGORIES.find((row) => row.id === trial?.categoryId);
    const matches = matchNewModels(allowed, {
      since: watch.newModels!.since,
      chosenInferenceId: watch.model.inferenceId,
      chosenPrice,
      capabilities: category ? [...category.capabilities] : [],
      needsImages: (watch.attachmentFileIds?.length ?? 0) > 0,
      alreadyReported: new Set(watch.newModels!.reportedIds),
    });
    if (matches.length === 0) {
      await db.collection<PromptWatchDocument>(DRIFT_PROMPT_WATCHES_COLLECTION).updateOne(
        { _id: watch._id, organizationId },
        { $set: { "newModels.lastScanAt": now } },
      );
      continue;
    }
    const found: FoundNewModel[] = matches.map((match) => ({
      inferenceId: match.inferenceId,
      displayName: match.displayName,
      providerSlug: match.providerSlug,
      price: match.price,
      chosenPrice,
      foundAt: now,
    }));
    await db.collection<PromptWatchDocument>(DRIFT_PROMPT_WATCHES_COLLECTION).updateOne(
      { _id: watch._id, organizationId },
      {
        $set: { "newModels.lastScanAt": now, updatedAt: now },
        $addToSet: { "newModels.reportedIds": { $each: found.map((row) => row.inferenceId) } },
        $push: { "newModels.found": { $each: found, $position: 0, $slice: MAX_FOUND } },
      },
    );
    const names = found.map((row) => row.displayName);
    const listed = names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ");
    result.alertsCreated += await createAlert(
      db,
      repo,
      {
        organizationId,
        type: "new_model",
        source: "comparison",
        projectId: watch.projectId,
        quickCompareId: watch.quickCompareId,
        promptWatchId: watch._id,
        teamId: watch.teamId ?? null,
        currentModelId: watch.model.inferenceId,
        message: `"${watch.choiceName}": ${found.length === 1 ? "a new model matches" : `${found.length} new models match`} (${listed})${chosenPrice === null ? "" : `, at no more than ${watch.model.displayName}'s price`}.`,
        dedupeKey: `new_model:${watch._id.toString()}:${found.map((row) => row.inferenceId).sort().join(",")}`,
        newModels: found.map((row) => ({ inferenceId: row.inferenceId, displayName: row.displayName, price: row.price })),
        eligibilityEvidence: [],
        confidence: 1,
        dataQuality: "complete",
        severity: "info",
        detectedAt: now,
      },
      config.notifyInApp,
      watch.createdBy,
    );
  }
  return result;
}

import type { Db, ObjectId } from "mongodb";
import { QUICK_COMPARES_COLLECTION } from "../../features/quick-compare/workflows/quick-compare/quick-compare.schema.js";
import type { Migration } from "../migration-runner.js";

const NAME_MAX = 80;

interface LegacyFile {
  fileId: string;
  name: string;
  mimeType: string;
}

interface LegacyComparison {
  _id: ObjectId;
  name?: string;
  prompt?: string;
  createdBy?: ObjectId;
  updatedAt?: Date;
  createdAt?: Date;
  attachment?: LegacyFile;
  runs?: Array<{ attachment?: LegacyFile } & Record<string, unknown>>;
  winnerInferenceId?: string;
  choice?: unknown;
}

/** The name an older winner gets: the comparison's name, or the start of its prompt. */
export function legacyChoiceName(doc: Pick<LegacyComparison, "name" | "prompt">): string {
  const named = doc.name?.trim();
  if (named) return named.slice(0, NAME_MAX);
  const excerpt = (doc.prompt ?? "").replace(/\s+/g, " ").trim();
  if (!excerpt) return "Model choice";
  return excerpt.length > NAME_MAX ? `${excerpt.slice(0, NAME_MAX - 1).trimEnd()}…` : excerpt;
}

/**
 * Comparisons (Quick Compare) attach several files and name the model a member chose.
 * - A single `attachment` (on the comparison and on each earlier run) becomes `attachments: [file]`.
 * - A winner with no `choice` gets one, named after the comparison or its prompt.
 */
export const migration045QuickCompareAttachmentsAndChoice: Migration = {
  name: "quick-compare-attachments-and-choice",
  version: 45,
  async up(db: Db): Promise<void> {
    const col = db.collection<LegacyComparison>(QUICK_COMPARES_COLLECTION);
    const cursor = col.find(
      {
        $or: [
          { attachment: { $exists: true } },
          { "runs.attachment": { $exists: true } },
          { winnerInferenceId: { $type: "string", $ne: "" }, choice: { $exists: false } },
        ],
      },
      { projection: { name: 1, prompt: 1, createdBy: 1, updatedAt: 1, createdAt: 1, attachment: 1, runs: 1, winnerInferenceId: 1, choice: 1 } },
    );
    for await (const doc of cursor) {
      const set: Record<string, unknown> = {};
      const unset: Record<string, ""> = {};
      if (doc.attachment) {
        set.attachments = [doc.attachment];
        unset.attachment = "";
      }
      if (doc.runs?.some((run) => run.attachment)) {
        set.runs = doc.runs.map(({ attachment, ...run }) => (attachment ? { ...run, attachments: [attachment] } : run));
      }
      if (doc.winnerInferenceId && !doc.choice) {
        set.choice = {
          name: legacyChoiceName(doc),
          ...(doc.createdBy ? { chosenBy: doc.createdBy } : {}),
          chosenAt: doc.updatedAt ?? doc.createdAt ?? new Date(),
        };
      }
      if (Object.keys(set).length === 0 && Object.keys(unset).length === 0) continue;
      await col.updateOne(
        { _id: doc._id },
        { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
      );
    }
  },
};

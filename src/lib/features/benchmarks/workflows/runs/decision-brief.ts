import { shownRecordName } from "../../../../decision-name";
import type { Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
  type GoldenDatasetDocument,
  type GoldenDatasetVersionDocument,
} from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import { describePiiTotals } from "../../../golden-datasets/workflows/datasets/pii-scan";
import { DecisionCommentService } from "./decision-comments";
import { scenarioLabel } from "../../../../find/scenario-label";
import { DecisionHistoryService, decisionStatusOf, type DecisionStatus } from "./decision-history.service";

/**
 * A shareable summary of one model decision, built only from stored records: what was chosen
 * and why, the evidence behind it, who moved it through approval, and what is still open.
 * Nothing is recomputed, so the brief matches what the app shows.
 */
export interface DecisionBrief {
  generatedAt: string;
  decision: {
    id: string;
    name: string;
    project: string | null;
    status: DecisionStatus;
    withoutBenchmark: boolean;
    /** Title of the scenario the benchmark tested, or null when it has none. */
    scenario: string | null;
  };
  /** The project prompt version the decision was made on. */
  prompt: { name: string; version: number } | null;
  /** Models the benchmark compared (empty for a decision without one). */
  candidates: string[];
  drift: { watching: boolean; since: string | null };
  model: { id: string; name: string; tier: string } | null;
  proposal: {
    proposedBy: string | null;
    proposedAt: string | null;
    reason: string | null;
    reviewedBy: string | null;
    reviewedAt: string | null;
    reviewNote: string | null;
  } | null;
  evidence: {
    dataset: string | null;
    datasetVersion: number | null;
    /** About the dataset version the benchmark ran on. Null for a decision without one. */
    datasetDetails: {
      cases: number;
      taskType: string | null;
      reviewedShare: number;
      /** "not_scanned" for versions stored before scanning existed. */
      piiStatus: "not_scanned" | "clean" | "findings" | "masked" | "acknowledged";
      piiTotals: Record<string, number>;
    } | null;
    completedAt: string | null;
    results: Array<{ model: string; rank: number; scores: Record<string, number> }>;
    recommendations: Array<{
      tier: string;
      model: string;
      monthlyCostUsd: number | null;
      p95LatencyMs: number | null;
      rationale: string;
    }>;
    noBenchmarkReason: string | null;
  };
  timeline: Array<{ at: string; event: string; by: string | null; note: string | null }>;
  discussion: { threads: number; unresolved: number };
}

const STATUS_TEXT: Record<DecisionStatus, string> = {
  approved: "Approved",
  superseded: "Replaced by a newer approval",
  proposed: "Awaiting approval",
  changes_requested: "Changes requested",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  recorded: "Recorded (no approval step)",
};

export async function buildDecisionBrief(
  db: Db,
  orgId: ObjectId,
  benchmarkId: ObjectId,
  now = new Date(),
): Promise<DecisionBrief | null> {
  const detail = await new DecisionHistoryService(db, orgId).getDecisionDetail(benchmarkId);
  if (!detail) return null;
  const { benchmark, modelNames, timeline } = detail;
  const recs = benchmark.recommendations?.recommendations ?? [];
  const nameOf = (modelId: string | undefined | null) =>
    !modelId ? "Unknown model" : modelNames[modelId] ?? recs.find((r) => r.modelId === modelId)?.modelName ?? modelId;

  const proposal = benchmark.recommendation;
  const chosen = benchmark.approvedModel ?? proposal;
  const people = await userNames(db, [proposal?.proposedBy, proposal?.reviewedBy]);
  const discussion = await new DecisionCommentService(db, orgId).list(benchmarkId);
  const withoutBenchmark = proposal?.withoutBenchmark ?? benchmark.approvedModel?.withoutBenchmark;

  return {
    generatedAt: now.toISOString(),
    decision: {
      id: benchmark._id.toString(),
      name: shownRecordName(benchmark.name),
      project: detail.projectName,
      status: decisionStatusOf(benchmark),
      withoutBenchmark: benchmark.kind === "decision",
      scenario: benchmark.scenarioId ? scenarioLabel(benchmark.scenarioId) : null,
    },
    prompt: benchmark.promptSnapshot ? { name: benchmark.promptSnapshot.name, version: benchmark.promptSnapshot.version } : null,
    candidates: benchmark.kind === "decision" ? [] : (benchmark.modelIds ?? []).map((id) => nameOf(id.toString())),
    drift: {
      watching: Boolean(benchmark.driftWatch?.enabled),
      since: benchmark.driftWatch?.enabled ? benchmark.driftWatch.enabledAt?.toISOString() ?? null : null,
    },
    model: chosen
      ? { id: chosen.modelId.toString(), name: withoutBenchmark?.modelName ?? nameOf(chosen.modelId.toString()), tier: chosen.tier }
      : null,
    proposal: proposal
      ? {
          proposedBy: people[proposal.proposedBy.toString()] ?? null,
          proposedAt: proposal.proposedAt.toISOString(),
          reason: proposal.reason ?? null,
          reviewedBy: proposal.reviewedBy ? people[proposal.reviewedBy.toString()] ?? null : null,
          reviewedAt: proposal.reviewedAt?.toISOString() ?? null,
          reviewNote: proposal.reviewNote ?? null,
        }
      : null,
    evidence: {
      dataset: detail.datasetName,
      datasetVersion: benchmark.datasetVersion ?? null,
      datasetDetails: await datasetDetails(db, orgId, benchmark.datasetId, benchmark.datasetVersion),
      completedAt: benchmark.completedAt?.toISOString() ?? null,
      results: (benchmark.summary?.modelResults ?? [])
        .slice()
        .sort((a, b) => a.rank - b.rank)
        .map((result) => ({ model: nameOf(result.modelId.toString()), rank: result.rank, scores: result.scores })),
      recommendations: recs.map((rec) => ({
        tier: rec.tier,
        model: rec.modelName,
        monthlyCostUsd: rec.projectedMonthlyCostUsd ?? rec.projectedMonthlyCost ?? null,
        p95LatencyMs: rec.latencyEstimates?.p95 ?? null,
        rationale: rec.rationale,
      })),
      noBenchmarkReason: withoutBenchmark?.reason ?? null,
    },
    timeline: timeline.map((event) => ({
      at: event.timestamp,
      event: event.label,
      by: event.actorName ?? null,
      note: event.note ?? null,
    })),
    discussion: {
      threads: discussion.comments.filter((c) => !c.parentId && !c.deleted).length,
      unresolved: discussion.unresolved,
    },
  };
}

async function datasetDetails(
  db: Db,
  orgId: ObjectId,
  datasetId: ObjectId | undefined,
  version: number | undefined,
): Promise<DecisionBrief["evidence"]["datasetDetails"]> {
  if (!datasetId || version == null) return null;
  const [dataset, versionDoc] = await Promise.all([
    db.collection<GoldenDatasetDocument>(GOLDEN_DATASETS_COLLECTION).findOne({ _id: datasetId, organizationId: orgId }, { projection: { taskType: 1 } }),
    db.collection<GoldenDatasetVersionDocument>(GOLDEN_DATASET_VERSIONS_COLLECTION).findOne(
      { datasetId, organizationId: orgId, version },
      { projection: { "samples.reviewed": 1, "metadata.piiScan.status": 1, "metadata.piiScan.totals": 1 } },
    ),
  ]);
  if (!versionDoc) return null;
  const cases = versionDoc.samples?.length ?? 0;
  const reviewed = (versionDoc.samples ?? []).filter((sample) => sample.reviewed !== false).length;
  const scan = versionDoc.metadata?.piiScan;
  return {
    cases,
    taskType: dataset?.taskType ?? null,
    reviewedShare: cases === 0 ? 0 : reviewed / cases,
    piiStatus: scan?.status ?? "not_scanned",
    piiTotals: (scan?.totals ?? {}) as Record<string, number>,
  };
}

const PII_STATUS_TEXT: Record<NonNullable<DecisionBrief["evidence"]["datasetDetails"]>["piiStatus"], string> = {
  not_scanned: "not scanned",
  clean: "clean",
  findings: "personal data found",
  masked: "masked",
  acknowledged: "personal data acknowledged",
};

async function userNames(db: Db, ids: Array<ObjectId | null | undefined>): Promise<Record<string, string>> {
  const list = ids.filter((id): id is ObjectId => Boolean(id));
  if (list.length === 0) return {};
  const users = await db
    .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
    .find({ _id: { $in: list } }, { projection: { name: 1, email: 1 } })
    .toArray();
  return Object.fromEntries(users.map((u) => [u._id.toString(), u.name || u.email || "Member"]));
}

/** One line, safe inside a Markdown table cell. */
function cell(value: unknown): string {
  return String(value ?? "—").replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
}

function quote(text: string): string {
  return text.split(/\r?\n/).map((line) => `> ${line}`).join("\n");
}

function money(value: number | null): string {
  return value == null ? "—" : `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

export function decisionBriefToMarkdown(brief: DecisionBrief): string {
  const out: string[] = [];
  const title = brief.decision.project ?? brief.decision.name;
  out.push(`# Model decision brief: ${title}`, "");
  out.push(`Generated ${brief.generatedAt} from WiseStackAI records. Decision ${brief.decision.id}.`, "");

  out.push("## Decision", "");
  out.push(`- **Status:** ${STATUS_TEXT[brief.decision.status]}`);
  if (brief.model) out.push(`- **Model:** ${brief.model.name} (${brief.model.tier === "manual" ? "chosen without a dataset test" : `${brief.model.tier} tier`})`);
  if (brief.decision.project) out.push(`- **Project:** ${brief.decision.project}`);
  if (brief.decision.scenario) out.push(`- **Scenario:** ${brief.decision.scenario}`);
  if (!brief.decision.withoutBenchmark) out.push(`- **Dataset test:** ${brief.decision.name}`);
  if (brief.prompt) out.push(`- **Prompt:** ${brief.prompt.name}, version ${brief.prompt.version}`);
  out.push(`- **Drift watch:** ${brief.drift.watching ? `on${brief.drift.since ? ` since ${brief.drift.since}` : ""}` : "off"}`);
  if (brief.proposal) {
    out.push(`- **Submitted by:** ${brief.proposal.proposedBy ?? "Unknown"} on ${brief.proposal.proposedAt}`);
    if (brief.proposal.reviewedAt) {
      out.push(`- **Reviewed by:** ${brief.proposal.reviewedBy ?? "Unknown"} on ${brief.proposal.reviewedAt}`);
    }
  }
  out.push("");
  if (brief.proposal?.reason && !brief.evidence.noBenchmarkReason) {
    out.push("### Reason", "", quote(brief.proposal.reason), "");
  }
  if (brief.proposal?.reviewNote) {
    out.push("### Reviewer note", "", quote(brief.proposal.reviewNote), "");
  }

  out.push("## Evidence", "");
  if (brief.evidence.noBenchmarkReason) {
    out.push("No dataset test was run. The reason given:", "", quote(brief.evidence.noBenchmarkReason), "");
  } else {
    if (brief.evidence.dataset) {
      out.push(`Test set: ${brief.evidence.dataset}${brief.evidence.datasetVersion ? ` (version ${brief.evidence.datasetVersion})` : ""}.`);
    }
    const details = brief.evidence.datasetDetails;
    if (details) {
      const pii = details.piiStatus === "findings" || details.piiStatus === "acknowledged"
        ? `${PII_STATUS_TEXT[details.piiStatus]}: ${describePiiTotals(details.piiTotals)}`
        : PII_STATUS_TEXT[details.piiStatus];
      out.push(
        `${details.cases} cases${details.taskType ? `, ${details.taskType.replace(/_/g, " ")}` : ""}, ${Math.round(details.reviewedShare * 100)}% reviewed by a person. Personal data scan: ${pii}.`,
      );
    }
    if (brief.evidence.completedAt) out.push(`Dataset test completed ${brief.evidence.completedAt}.`);
    if (brief.candidates.length > 0) out.push(`Candidates: ${brief.candidates.join(", ")}.`);
    out.push("");
    if (brief.evidence.results.length > 0) {
      const metrics = [...new Set(brief.evidence.results.flatMap((r) => Object.keys(r.scores)))];
      out.push(`| Rank | Model | ${metrics.map(cell).join(" | ")} |`);
      out.push(`| --- | --- | ${metrics.map(() => "---").join(" | ")} |`);
      for (const result of brief.evidence.results) {
        const scores = metrics.map((m) => (result.scores[m] == null ? "—" : result.scores[m].toFixed(3)));
        out.push(`| ${result.rank} | ${cell(result.model)} | ${scores.join(" | ")} |`);
      }
      out.push("");
    }
    if (brief.evidence.recommendations.length > 0) {
      out.push("### Recommendations", "");
      out.push("| Tier | Model | Monthly cost | p95 latency | Why |", "| --- | --- | --- | --- | --- |");
      for (const rec of brief.evidence.recommendations) {
        out.push(
          `| ${cell(rec.tier)} | ${cell(rec.model)} | ${money(rec.monthlyCostUsd)} | ${rec.p95LatencyMs == null ? "—" : `${Math.round(rec.p95LatencyMs)} ms`} | ${cell(rec.rationale)} |`,
        );
      }
      out.push("");
    }
  }

  out.push("## History", "");
  for (const event of brief.timeline) {
    out.push(`- ${event.at}: ${event.event}${event.by ? ` (${event.by})` : ""}`);
    if (event.note) out.push(`  - ${event.note.replace(/\r?\n/g, " ")}`);
  }
  out.push("");

  out.push("## Open discussion", "");
  out.push(
    brief.discussion.threads === 0
      ? "No comments."
      : `${brief.discussion.unresolved} of ${brief.discussion.threads} comment ${brief.discussion.threads === 1 ? "thread is" : "threads are"} unresolved.`,
  );
  out.push("");
  return out.join("\n");
}

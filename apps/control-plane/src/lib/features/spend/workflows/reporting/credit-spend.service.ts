import { type Db, ObjectId } from "mongodb";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema";
import { PROJECTS_COLLECTION } from "../../../../modules/project/project.schema";
import { PRESETS_COLLECTION } from "../../../../modules/presets/preset.schema";
import { TEAMS_COLLECTION } from "../../../../modules/teams/team.schema";
import { EVALUATIONS_COLLECTION } from "../../../evaluations/workflows/runs/evaluation.schema";
import { GOLDEN_SYNTHESIS_JOBS_COLLECTION } from "../../../golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import { MODEL_MATCHERS_COLLECTION } from "../../../model-matcher/workflows/matcher/model-matcher.schema";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import { QUICK_PROMPTS_COLLECTION } from "../../../../modules/quick-prompt/quick-prompt.schema";
import {
  CREDIT_USAGE_RECORDS_COLLECTION,
  isCreditUsageReason,
  type CreditSpendModelLine,
  type CreditUsageReason,
  type CreditUsageRecordDocument,
} from "../../../billing/workflows/accounts/billing.schema";
import { roundCredits } from "./credit-spend-lines";

const DAY_MS = 24 * 60 * 60 * 1000;
const UNASSIGNED = "Unassigned";
const TOP_RUNS = 10;
const RANK_LIMIT = 50;
const DEFAULT_EXECUTION_LIMIT = 25;
const MAX_EXECUTION_LIMIT = 100;

const ADDED_REASONS = new Set<CreditUsageReason>([
  "top_up",
  "plan_allowance",
  "monthly_allowance",
  "admin_grant",
  "adjustment",
]);

export class CreditSpendQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CreditSpendQueryError";
  }
}

export interface CreditSpendQuery {
  from?: Date;
  to?: Date;
  teamId?: ObjectId;
  projectId?: ObjectId;
  workspaceId?: ObjectId;
  reason?: CreditUsageReason;
  createdBy?: ObjectId;
}

export interface CreditSpendExecutionQuery extends CreditSpendQuery {
  limit?: number;
  cursor?: string;
}

export interface CreditSpendBucket {
  id: string | null;
  name: string;
  credits: number;
  runCount: number;
}

export interface CreditSpendReasonRow {
  reason: string;
  credits: number;
  runCount: number;
}

export interface CreditSpendRunRow {
  activityId: string;
  reason: string;
  name: string;
  teamId: string | null;
  teamName: string;
  projectId: string | null;
  projectName: string;
  workspaceId: string | null;
  workspaceName: string;
  credits: number;
  models: string[];
}

export interface CreditSpendModelRow {
  modelId?: string;
  inferenceId?: string;
  displayName: string;
  providerSlug?: string;
  credits: number;
  runCount: number;
  input1kTokens?: number;
  output1kTokens?: number;
  currency?: string;
  rateSource?: string;
}

export interface CreditSpendSummary {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  totalSpent: number;
  previousTotalSpent: number;
  totalAdded: number;
  previousTotalAdded: number;
  byReason: CreditSpendReasonRow[];
  byTeam: CreditSpendBucket[];
  byProject: CreditSpendBucket[];
  byMember: CreditSpendBucket[];
  topRuns: CreditSpendRunRow[];
  byModel: CreditSpendModelRow[];
}

export interface CreditSpendExecutionLine {
  id: string;
  createdAt: string;
  reason: string;
  credits: number;
  name: string;
  activityId: string | null;
  createdBy: string | null;
  memberName: string;
}

export interface CreditSpendExecutionPage {
  executions: CreditSpendExecutionLine[];
  nextCursor: string | null;
}

export interface OrgSpendRank {
  organizationId: string;
  name: string;
  creditsSpent: number;
}

interface ScopeBucket {
  id: string | null;
  credits: number;
  runs: Set<string>;
}

interface ReasonBucket {
  credits: number;
  runs: Set<string>;
}

interface RunBucket {
  reason: string;
  teamId: string | null;
  projectId: string | null;
  workspaceId: string | null;
  credits: number;
  models: Set<string>;
}

interface ModelBucket {
  modelId?: string;
  inferenceId?: string;
  displayName: string;
  providerSlug?: string;
  credits: number;
  runs: Set<string>;
  input1kTokens?: number;
  output1kTokens?: number;
  currency?: string;
  rateSource?: string;
}

interface WindowTotals {
  totalSpent: number;
  totalAdded: number;
  byReason: CreditSpendReasonRow[];
  byTeam: CreditSpendBucket[];
  byProject: CreditSpendBucket[];
  byMember: CreditSpendBucket[];
  topRuns: CreditSpendRunRow[];
  byModel: CreditSpendModelRow[];
}

export class CreditSpendService {
  constructor(
    private db: Db,
    private orgId: ObjectId,
  ) {}

  async summarize(query: CreditSpendQuery = {}): Promise<CreditSpendSummary> {
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 30 * DAY_MS);
    if (from > to) throw new CreditSpendQueryError("from must be before to");
    const duration = Math.max(to.getTime() - from.getTime(), 0);
    const previousTo = from;
    const previousFrom = new Date(from.getTime() - duration);
    const [current, previous] = await Promise.all([
      this.window(from, to, true, query),
      this.window(previousFrom, previousTo, false, query),
    ]);
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      previousFrom: previousFrom.toISOString(),
      previousTo: previousTo.toISOString(),
      totalSpent: current.totalSpent,
      previousTotalSpent: previous.totalSpent,
      totalAdded: current.totalAdded,
      previousTotalAdded: previous.totalAdded,
      byReason: current.byReason,
      byTeam: current.byTeam,
      byProject: current.byProject,
      byMember: current.byMember,
      topRuns: current.topRuns,
      byModel: current.byModel,
    };
  }

  async listExecutions(query: CreditSpendExecutionQuery = {}): Promise<CreditSpendExecutionPage> {
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 30 * DAY_MS);
    if (from > to) throw new CreditSpendQueryError("from must be before to");
    const limit = clampLimit(query.limit);
    const clauses: Record<string, unknown>[] = [
      { organizationId: this.orgId },
      { createdAt: { $gte: from, $lte: to } },
      { $or: [{ reason: "refund" }, { amount: { $lt: 0 } }] },
    ];
    if (query.teamId) clauses.push({ teamId: query.teamId });
    if (query.projectId) clauses.push({ projectId: query.projectId });
    if (query.workspaceId) clauses.push({ workspaceId: query.workspaceId });
    if (query.createdBy) clauses.push({ createdBy: query.createdBy });
    if (query.reason) {
      clauses.push({
        $or: [{ reason: query.reason }, { reason: "refund", spendReason: query.reason }],
      });
    }
    if (query.cursor) clauses.push(cursorClause(query.cursor));

    const rows = await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .find({ $and: clauses })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .toArray();
    const page = rows.slice(0, limit);
    const names = await this.activityNames(
      page.map((row) => ({
        id: row.activityId ?? row.evaluationId?.toString() ?? row.referenceId ?? "",
        reason: activityReason(row) ?? row.reason,
      })),
    );
    const memberNames = await userLabels(
      this.db,
      page.map((row) => row.createdBy?.toString() ?? "").filter(Boolean),
    );
    const last = page.at(-1);
    return {
      executions: page.map((row) => {
        const activityId = row.activityId ?? row.evaluationId?.toString() ?? row.referenceId ?? null;
        const reason = activityReason(row) ?? row.reason;
        const memberId = row.createdBy?.toString() ?? null;
        return {
          id: row._id.toString(),
          createdAt: row.createdAt.toISOString(),
          reason,
          credits: roundCredits(-row.amount),
          name: (activityId && names.get(activityId)) || activityId || reason,
          activityId,
          createdBy: memberId,
          memberName: label(memberId, memberNames),
        };
      }),
      nextCursor:
        rows.length > limit && last
          ? `${last.createdAt.toISOString()}|${last._id.toString()}`
          : null,
    };
  }

  static async rankOrganizations(
    db: Db,
    query: Pick<CreditSpendQuery, "from" | "to"> = {},
  ): Promise<OrgSpendRank[]> {
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 30 * DAY_MS);
    if (from > to) throw new CreditSpendQueryError("from must be before to");
    const rows = await db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .aggregate<{ _id: ObjectId; net: number }>([
        {
          $match: {
            createdAt: { $gte: from, $lte: to },
            $or: [{ reason: "refund" }, { amount: { $lt: 0 } }],
          },
        },
        { $group: { _id: "$organizationId", net: { $sum: "$amount" } } },
        { $sort: { net: 1 } },
        { $limit: RANK_LIMIT },
      ])
      .toArray();
    const ids = rows.map((row) => row._id).filter((id) => id instanceof ObjectId);
    const orgs = await db
      .collection(ORGANIZATIONS_COLLECTION)
      .find({ _id: { $in: ids } }, { projection: { name: 1 } })
      .toArray();
    const names = new Map(orgs.map((org) => [org._id.toString(), String(org.name ?? "")]));
    return rows.map((row) => ({
      organizationId: row._id.toString(),
      name: names.get(row._id.toString()) || "Organization",
      creditsSpent: roundCredits(-row.net),
    }));
  }

  private async window(
    start: Date,
    end: Date,
    endInclusive: boolean,
    query: CreditSpendQuery,
  ): Promise<WindowTotals> {
    const rows = await this.db
      .collection<CreditUsageRecordDocument>(CREDIT_USAGE_RECORDS_COLLECTION)
      .find(matchFor(this.orgId, start, end, endInclusive, query))
      .toArray();
    return this.fold(rows, query.reason ?? "evaluation_run");
  }

  private async fold(
    rows: CreditUsageRecordDocument[],
    modelReason: CreditUsageReason,
  ): Promise<WindowTotals> {
    let spent = 0;
    let added = 0;
    const reasons = new Map<string, ReasonBucket>();
    const teams = new Map<string, ScopeBucket>();
    const projects = new Map<string, ScopeBucket>();
    const members = new Map<string, ScopeBucket>();
    const runs = new Map<string, RunBucket>();
    const models = new Map<string, ModelBucket>();

    for (const row of rows) {
      if (row.reason !== "refund" && row.amount > 0 && ADDED_REASONS.has(row.reason)) {
        added += row.amount;
        continue;
      }
      if (row.reason !== "refund" && row.amount >= 0) continue;

      const reason = activityReason(row);
      const key = activityKey(row);
      const credits = -row.amount;
      spent += credits;

      if (reason) {
        const bucket = reasons.get(reason) ?? { credits: 0, runs: new Set<string>() };
        bucket.credits += credits;
        if (row.amount < 0) bucket.runs.add(key);
        reasons.set(reason, bucket);
      }

      addScope(teams, row.teamId?.toString() ?? null, credits, key, row.amount < 0);
      addScope(projects, row.projectId?.toString() ?? null, credits, key, row.amount < 0);
      addScope(members, row.createdBy?.toString() ?? null, credits, key, row.amount < 0);

      const run = runs.get(key) ?? {
        reason: reason ?? row.reason,
        teamId: row.teamId?.toString() ?? null,
        projectId: row.projectId?.toString() ?? null,
        workspaceId: row.workspaceId?.toString() ?? null,
        credits: 0,
        models: new Set<string>(),
      };
      run.credits += credits;
      for (const line of row.models ?? []) {
        if (line.displayName) run.models.add(line.displayName);
      }
      runs.set(key, run);

      if (reason === modelReason) {
        for (const line of row.models ?? []) {
          addModel(models, line, key, row.activityId ?? key);
        }
      }
    }

    const [teamNames, projectNames, memberNames, workspaceNames, runNames] = await Promise.all([
      namesById(this.db, TEAMS_COLLECTION, idsOf(teams)),
      namesById(this.db, PROJECTS_COLLECTION, idsOf(projects)),
      userLabels(this.db, idsOf(members)),
      namesById(
        this.db,
        PRESETS_COLLECTION,
        [...runs.values()]
          .map((run) => run.workspaceId)
          .filter((id): id is string => Boolean(id)),
      ),
      this.runNames(runs),
    ]);

    const topRuns = [...runs.entries()]
      .map(([activityId, run]) => ({
        activityId,
        reason: run.reason,
        name: runNames.get(activityId) ?? activityId,
        teamId: run.teamId,
        teamName: label(run.teamId, teamNames),
        projectId: run.projectId,
        projectName: label(run.projectId, projectNames),
        workspaceId: run.workspaceId,
        workspaceName: label(run.workspaceId, workspaceNames),
        credits: roundCredits(run.credits),
        models: [...run.models],
      }))
      .filter((run) => run.credits !== 0)
      .sort((a, b) => b.credits - a.credits)
      .slice(0, TOP_RUNS);

    return {
      totalSpent: roundCredits(spent),
      totalAdded: roundCredits(added),
      byReason: [...reasons.entries()]
        .map(([reason, bucket]) => ({
          reason,
          credits: roundCredits(bucket.credits),
          runCount: bucket.runs.size,
        }))
        .filter((row) => row.credits !== 0)
        .sort((a, b) => b.credits - a.credits),
      byTeam: scopeRows(teams, teamNames),
      byProject: scopeRows(projects, projectNames),
      byMember: scopeRows(members, memberNames),
      topRuns,
      byModel: [...models.values()]
        .map((bucket) => ({
          ...(bucket.modelId ? { modelId: bucket.modelId } : {}),
          ...(bucket.inferenceId ? { inferenceId: bucket.inferenceId } : {}),
          displayName: bucket.displayName,
          ...(bucket.providerSlug ? { providerSlug: bucket.providerSlug } : {}),
          credits: roundCredits(bucket.credits),
          runCount: bucket.runs.size,
          ...(bucket.input1kTokens !== undefined
            ? { input1kTokens: bucket.input1kTokens }
            : {}),
          ...(bucket.output1kTokens !== undefined
            ? { output1kTokens: bucket.output1kTokens }
            : {}),
          ...(bucket.currency ? { currency: bucket.currency } : {}),
          ...(bucket.rateSource ? { rateSource: bucket.rateSource } : {}),
        }))
        .filter((row) => row.credits !== 0)
        .sort((a, b) => b.credits - a.credits),
    };
  }

  private async runNames(runs: Map<string, RunBucket>): Promise<Map<string, string>> {
    const byReason = new Map<string, string[]>();
    for (const [activityId, run] of runs) {
      const list = byReason.get(run.reason) ?? [];
      list.push(activityId);
      byReason.set(run.reason, list);
    }
    const names = new Map<string, string>();
    const load = async (
      reason: string,
      collection: string,
      labelOf: (doc: Record<string, unknown>) => string,
    ) => {
      const ids = (byReason.get(reason) ?? []).filter((id) => ObjectId.isValid(id));
      if (ids.length === 0) return;
      const docs = await this.db
        .collection(collection)
        .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } })
        .toArray();
      for (const doc of docs) {
        const text = labelOf(doc as Record<string, unknown>).trim();
        if (text) names.set(doc._id.toString(), text.slice(0, 80));
      }
    };
    await Promise.all([
      load("evaluation_run", EVALUATIONS_COLLECTION, (doc) => String(doc.name ?? "")),
      load("model_matcher", MODEL_MATCHERS_COLLECTION, (doc) => String(doc.prompt ?? "")),
      load("quick_prompt", QUICK_PROMPTS_COLLECTION, (doc) => String(doc.prompt ?? "")),
      load("golden_synthesis", GOLDEN_SYNTHESIS_JOBS_COLLECTION, (doc) =>
        String(doc.datasetName ?? ""),
      ),
    ]);
    return names;
  }

  private async activityNames(
    entries: { id: string; reason: string }[],
  ): Promise<Map<string, string>> {
    const runs = new Map<string, RunBucket>();
    for (const entry of entries) {
      if (!entry.id || runs.has(entry.id)) continue;
      runs.set(entry.id, {
        reason: entry.reason,
        teamId: null,
        projectId: null,
        workspaceId: null,
        credits: 0,
        models: new Set<string>(),
      });
    }
    return this.runNames(runs);
  }
}

export function parseCreditSpendQuery(url: URL): CreditSpendQuery {
  const query: CreditSpendQuery = {};
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from) query.from = parseDateParam(from, "from");
  if (to) query.to = parseDateParam(to, "to");
  const teamId = url.searchParams.get("teamId");
  const projectId = url.searchParams.get("projectId");
  const workspaceId = url.searchParams.get("workspaceId");
  if (teamId) query.teamId = parseObjectIdParam(teamId, "teamId");
  if (projectId) query.projectId = parseObjectIdParam(projectId, "projectId");
  if (workspaceId) query.workspaceId = parseObjectIdParam(workspaceId, "workspaceId");
  const reason = url.searchParams.get("reason");
  if (reason) {
    if (!isCreditUsageReason(reason)) {
      throw new CreditSpendQueryError("Invalid reason");
    }
    query.reason = reason;
  }
  return query;
}

export function parseCreditSpendExecutionQuery(url: URL): CreditSpendExecutionQuery {
  const query: CreditSpendExecutionQuery = parseCreditSpendQuery(url);
  const createdBy = url.searchParams.get("createdBy");
  if (createdBy) query.createdBy = parseObjectIdParam(createdBy, "createdBy");
  const limit = url.searchParams.get("limit");
  if (limit) {
    const parsed = Number(limit);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new CreditSpendQueryError("Invalid limit");
    }
    query.limit = parsed;
  }
  const cursor = url.searchParams.get("cursor");
  if (cursor) query.cursor = cursor;
  return query;
}

function clampLimit(limit: number | undefined): number {
  if (limit == null) return DEFAULT_EXECUTION_LIMIT;
  return Math.min(limit, MAX_EXECUTION_LIMIT);
}

function cursorClause(cursor: string): Record<string, unknown> {
  const split = cursor.lastIndexOf("|");
  if (split <= 0) throw new CreditSpendQueryError("Invalid cursor");
  const createdAt = new Date(cursor.slice(0, split));
  const id = cursor.slice(split + 1);
  if (Number.isNaN(createdAt.getTime()) || !ObjectId.isValid(id)) {
    throw new CreditSpendQueryError("Invalid cursor");
  }
  const objectId = new ObjectId(id);
  return {
    $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: objectId } }],
  };
}

async function userLabels(db: Db, ids: string[]): Promise<Map<string, string>> {
  const objectIds = [...new Set(ids.filter((id) => ObjectId.isValid(id)))].map(
    (id) => new ObjectId(id),
  );
  if (objectIds.length === 0) return new Map();
  const docs = await db
    .collection(AUTH_COLLECTIONS.users)
    .find({ _id: { $in: objectIds } }, { projection: { name: 1, email: 1 } })
    .toArray();
  return new Map(
    docs.map((doc) => {
      const name = String(doc.name ?? "").trim();
      const email = String(doc.email ?? "").trim();
      return [doc._id.toString(), name || email || "Member"] as const;
    }),
  );
}

function parseDateParam(value: string, bound: "from" | "to"): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(
      bound === "to" ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`,
    );
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new CreditSpendQueryError(`Invalid ${bound} date`);
  }
  return date;
}

function parseObjectIdParam(value: string, label: string): ObjectId {
  if (!ObjectId.isValid(value)) {
    throw new CreditSpendQueryError(`Invalid ${label}`);
  }
  return new ObjectId(value);
}

function matchFor(
  organizationId: ObjectId,
  start: Date,
  end: Date,
  endInclusive: boolean,
  query: CreditSpendQuery,
): Record<string, unknown> {
  const match: Record<string, unknown> = {
    organizationId,
    createdAt: endInclusive ? { $gte: start, $lte: end } : { $gte: start, $lt: end },
  };
  if (query.teamId) match.teamId = query.teamId;
  if (query.projectId) match.projectId = query.projectId;
  if (query.workspaceId) match.workspaceId = query.workspaceId;
  if (query.reason) {
    match.$or = [{ reason: query.reason }, { reason: "refund", spendReason: query.reason }];
  }
  return match;
}

function activityKey(row: CreditUsageRecordDocument): string {
  return (
    row.activityId ??
    row.evaluationId?.toString() ??
    row.referenceId ??
    row._id.toString()
  );
}

function activityReason(row: CreditUsageRecordDocument): string | undefined {
  if (row.reason === "refund") return row.spendReason;
  if (row.amount < 0) return row.reason;
  return undefined;
}

function addScope(
  buckets: Map<string, ScopeBucket>,
  id: string | null,
  credits: number,
  activityId: string,
  countsRun: boolean,
): void {
  const key = id ?? "";
  const bucket = buckets.get(key) ?? { id, credits: 0, runs: new Set<string>() };
  bucket.credits += credits;
  if (countsRun) bucket.runs.add(activityId);
  buckets.set(key, bucket);
}

function addModel(
  buckets: Map<string, ModelBucket>,
  line: CreditSpendModelLine,
  activityId: string,
  runId: string,
): void {
  const identity = line.modelId ?? line.inferenceId ?? line.displayName;
  const rateKey = [
    line.input1kTokens ?? "",
    line.output1kTokens ?? "",
    line.currency ?? "",
  ].join("|");
  const key = `${identity}|${rateKey}`;
  const bucket = buckets.get(key) ?? {
    modelId: line.modelId,
    inferenceId: line.inferenceId,
    displayName: line.displayName,
    providerSlug: line.providerSlug,
    credits: 0,
    runs: new Set<string>(),
    input1kTokens: line.input1kTokens,
    output1kTokens: line.output1kTokens,
    currency: line.currency,
    rateSource: line.rateSource,
  };
  bucket.credits += -line.credits;
  bucket.runs.add(runId || activityId);
  buckets.set(key, bucket);
}

function idsOf(buckets: Map<string, ScopeBucket>): string[] {
  return [...buckets.values()]
    .map((bucket) => bucket.id)
    .filter((id): id is string => Boolean(id));
}

function scopeRows(
  buckets: Map<string, ScopeBucket>,
  names: Map<string, string>,
): CreditSpendBucket[] {
  return [...buckets.values()]
    .map((bucket) => ({
      id: bucket.id,
      name: label(bucket.id, names),
      credits: roundCredits(bucket.credits),
      runCount: bucket.runs.size,
    }))
    .filter((row) => row.credits !== 0)
    .sort((a, b) => b.credits - a.credits);
}

function label(id: string | null, names: Map<string, string>): string {
  if (!id) return UNASSIGNED;
  return names.get(id) || UNASSIGNED;
}

async function namesById(
  db: Db,
  collection: string,
  ids: string[],
): Promise<Map<string, string>> {
  const objectIds = [...new Set(ids.filter((id) => ObjectId.isValid(id)))].map(
    (id) => new ObjectId(id),
  );
  if (objectIds.length === 0) return new Map();
  const docs = await db
    .collection(collection)
    .find({ _id: { $in: objectIds } }, { projection: { name: 1 } })
    .toArray();
  return new Map(docs.map((doc) => [doc._id.toString(), String(doc.name ?? "")]));
}

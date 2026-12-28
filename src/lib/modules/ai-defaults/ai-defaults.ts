/**
 * An org's AI defaults: which model drafts and generates its datasets (per kind of input), and how
 * many credits generation may spend. Org admins set them during onboarding or in Settings → AI
 * defaults. An org that never saved them gets the values below, so nothing is required to start.
 */
import { ObjectId, type Db } from "mongodb";
import { SystemConfigService } from "../system-config/system-config.service";
import { ConfigValidationError } from "../system-config/system-config.schema";
import { listPlatformModelUseCases, type PlatformModelRow } from "../platform-models/platform-models";
import { CREDIT_USAGE_RECORDS_COLLECTION } from "../../features/billing/workflows/accounts/billing.schema";
import { assertWithinCreditLimits, spendableCredits, type CreditSpender } from "../../features/billing/workflows/accounts/credit-limits";
import { BillingService } from "../../features/billing/workflows/accounts/billing.service";
import { NotificationService } from "../notification/notification.service";
import { orgMembersWithPermission } from "../notification/notification-recipients";

export const MAX_CREDITS_PER_GENERATION_KEY = "aiDefaults.maxCreditsPerGeneration";
export const MONTHLY_GENERATION_BUDGET_KEY = "aiDefaults.monthlyGenerationBudget";
/** Records when the 80% warning went out, so it is sent once a month. */
const BUDGET_WARNED_KEY = "aiDefaults.budgetWarnedMonth";

export const DEFAULT_MAX_CREDITS_PER_GENERATION = 200;
export const GENERATION_LIMIT_MAX = 10_000_000;
/** Share of the monthly budget at which org admins are told. */
export const BUDGET_WARNING_SHARE = 0.8;
/** The ledger reason every drafting and generation charge uses. */
export const GENERATION_CREDIT_REASON = "golden_synthesis";

export interface AiGenerationLimits {
	/** Most credits one generation (or draft) may use. */
	maxCreditsPerGeneration: number;
	/** Credits generation may use each calendar month (UTC), or null for no budget. */
	monthlyGenerationBudget: number | null;
}

export interface AiDefaults extends AiGenerationLimits {
	models: PlatformModelRow[];
	canSelectModels: boolean;
	/** True once an admin saved the defaults (or kept them during onboarding). */
	saved: boolean;
	balance: number;
	spentThisMonth: number;
}

function asLimit(value: unknown): number | null {
	return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

export async function getGenerationLimits(db: Db, orgId: ObjectId): Promise<AiGenerationLimits & { saved: boolean }> {
	const config = new SystemConfigService(db);
	const [perGeneration, budget] = await Promise.all([
		config.getConfig(MAX_CREDITS_PER_GENERATION_KEY, "org", orgId.toString()),
		config.getConfig(MONTHLY_GENERATION_BUDGET_KEY, "org", orgId.toString()),
	]);
	return {
		maxCreditsPerGeneration: asLimit(perGeneration) ?? DEFAULT_MAX_CREDITS_PER_GENERATION,
		monthlyGenerationBudget: asLimit(budget),
		saved: perGeneration !== null,
	};
}

function monthStart(now = new Date()): Date {
	return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Credits drafting and generation used this calendar month (UTC), less what was given back. */
export async function generationSpentThisMonth(db: Db, orgId: ObjectId, now = new Date()): Promise<number> {
	const [row] = await db
		.collection(CREDIT_USAGE_RECORDS_COLLECTION)
		.aggregate<{ spent: number }>([
			{
				$match: {
					organizationId: orgId,
					createdAt: { $gte: monthStart(now) },
					$or: [
						{ reason: GENERATION_CREDIT_REASON, amount: { $lt: 0 } },
						{ reason: "refund", spendReason: GENERATION_CREDIT_REASON },
					],
				},
			},
			{ $group: { _id: null, spent: { $sum: { $multiply: ["$amount", -1] } } } },
		])
		.toArray();
	return Math.max(0, row?.spent ?? 0);
}

export async function getAiDefaults(db: Db, orgId: ObjectId): Promise<AiDefaults> {
	const [limits, listing, balance, spentThisMonth] = await Promise.all([
		getGenerationLimits(db, orgId),
		listPlatformModelUseCases(db, orgId),
		new BillingService(db, orgId).getBalance().catch(() => 0),
		generationSpentThisMonth(db, orgId),
	]);
	return {
		...limits,
		models: listing.useCases,
		canSelectModels: listing.canSelect,
		balance,
		spentThisMonth,
	};
}

function parseLimit(value: unknown, field: string): number | null {
	if (value === null) return null;
	if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > GENERATION_LIMIT_MAX) {
		throw new ConfigValidationError(`${field} must be a whole number of credits from 1 to ${GENERATION_LIMIT_MAX.toLocaleString()}`);
	}
	return value;
}

/** Saves the limits. Saving the defaults unchanged still marks them as chosen. */
export async function setGenerationLimits(
	db: Db,
	orgId: ObjectId,
	input: { maxCreditsPerGeneration?: unknown; monthlyGenerationBudget?: unknown },
	ctx: { headers: Headers; actorId: ObjectId },
): Promise<AiGenerationLimits & { saved: boolean }> {
	const config = new SystemConfigService(db);
	const current = await getGenerationLimits(db, orgId);
	const perGeneration =
		input.maxCreditsPerGeneration === undefined
			? current.maxCreditsPerGeneration
			: parseLimit(input.maxCreditsPerGeneration, "The most credits per generation") ?? DEFAULT_MAX_CREDITS_PER_GENERATION;
	const budget =
		input.monthlyGenerationBudget === undefined
			? current.monthlyGenerationBudget
			: parseLimit(input.monthlyGenerationBudget, "The monthly budget");
	const scope = { scope: "org" as const, scopeId: orgId.toString() };
	await config.setConfig(
		{ key: MAX_CREDITS_PER_GENERATION_KEY, value: perGeneration, valueType: "number", ...scope, description: "Most credits one dataset generation may use" },
		ctx,
	);
	if (budget === null) {
		await config.deleteConfig(MONTHLY_GENERATION_BUDGET_KEY, "org", orgId.toString(), ctx);
	} else {
		await config.setConfig(
			{ key: MONTHLY_GENERATION_BUDGET_KEY, value: budget, valueType: "number", ...scope, description: "Monthly credit budget for dataset generation" },
			ctx,
		);
	}
	return getGenerationLimits(db, orgId);
}

export class GenerationCreditsError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "GenerationCreditsError";
	}
}

export interface GenerationAllowance {
	balance: number;
	/** Credits this person can still use here: the balance, or less when a credit limit is tighter. */
	left: number;
	/** The most one generation may use now: the smallest of the per-generation cap, the budget left, the balance and the credit limits. */
	available: number;
}

export async function generationAllowance(db: Db, orgId: ObjectId, spender: CreditSpender): Promise<GenerationAllowance> {
	const [limits, { balance, available }, spent] = await Promise.all([
		getGenerationLimits(db, orgId),
		spendableCredits(db, orgId, spender),
		generationSpentThisMonth(db, orgId),
	]);
	const budgetLeft = limits.monthlyGenerationBudget === null ? Infinity : Math.max(0, limits.monthlyGenerationBudget - spent);
	return { balance, left: available, available: Math.max(0, Math.min(limits.maxCreditsPerGeneration, budgetLeft, available)) };
}

/**
 * Refuses a generation before any work when it would exceed the org's per-generation cap, its
 * monthly budget, a credit limit (`CreditLimitReachedError`), or its balance. The message says what to do, for the person who started it.
 */
export async function assertGenerationAffordable(db: Db, orgId: ObjectId, estimate: number, spender: CreditSpender): Promise<void> {
	if (estimate <= 0) return;
	const [limits, balance, spent] = await Promise.all([
		getGenerationLimits(db, orgId),
		new BillingService(db, orgId).getBalance().catch(() => 0),
		generationSpentThisMonth(db, orgId),
	]);
	if (estimate > limits.maxCreditsPerGeneration) {
		throw new GenerationCreditsError(
			`This needs about ${estimate.toLocaleString()} credits, more than the ${limits.maxCreditsPerGeneration.toLocaleString()} your organization allows for one generation. Use fewer documents or cases, or ask an org admin to raise the limit in Settings → AI defaults.`,
		);
	}
	if (limits.monthlyGenerationBudget !== null && spent + estimate > limits.monthlyGenerationBudget) {
		throw new GenerationCreditsError(
			`This needs about ${estimate.toLocaleString()} credits, and ${spent.toLocaleString()} of this month's ${limits.monthlyGenerationBudget.toLocaleString()}-credit generation budget is used. Ask an org admin to raise it in Settings → AI defaults.`,
		);
	}
	await assertWithinCreditLimits(db, orgId, spender, estimate);
	if (estimate > balance) {
		throw new GenerationCreditsError(
			`This needs about ${estimate.toLocaleString()} credits and your organization has ${balance.toLocaleString()}. Top up in Settings → Billing, or ask an admin to.`,
		);
	}
}

/** Tells org admins once a month when generation passes 80% of the monthly budget. Never throws. */
export async function warnIfNearBudget(db: Db, orgId: ObjectId, now = new Date()): Promise<void> {
	try {
		const limits = await getGenerationLimits(db, orgId);
		if (limits.monthlyGenerationBudget === null) return;
		const spent = await generationSpentThisMonth(db, orgId, now);
		if (spent < limits.monthlyGenerationBudget * BUDGET_WARNING_SHARE) return;
		const month = monthStart(now).toISOString().slice(0, 7);
		const config = new SystemConfigService(db);
		if ((await config.getConfig(BUDGET_WARNED_KEY, "org", orgId.toString())) === month) return;
		const system = { headers: new Headers(), actorId: new ObjectId("000000000000000000000000") };
		await config.setConfig(
			{ key: BUDGET_WARNED_KEY, value: month, valueType: "string", scope: "org", scopeId: orgId.toString(), description: "Month the generation budget warning was sent" },
			system,
		);
		const admins = await orgMembersWithPermission(db, orgId, "org.manage");
		const reached = spent >= limits.monthlyGenerationBudget;
		await new NotificationService(db, orgId).publish({
			eventType: "credits.generation_budget_warning",
			title: reached ? "Monthly generation budget used up" : "Generation budget at 80%",
			message: `Dataset drafting and generation used ${spent.toLocaleString()} of ${limits.monthlyGenerationBudget.toLocaleString()} credits this month.`,
			href: "/app/settings/ai-defaults",
			severity: reached ? "critical" : "warning",
			data: { spent, budget: limits.monthlyGenerationBudget, month },
			recipients: admins,
		});
	} catch {
		// A failed warning must never fail the charge that triggered it.
	}
}

import type {
  CreditLedgerWriteOptions,
  CreditSpendModelLine,
  CreditUsageRecordDocument,
} from "../../../billing/workflows/accounts/billing.schema";

import { hasKnownPrice } from "../../../model-registry/workflows/catalog/model-pricing";

const MICROS = 1_000_000;

export function roundCredits(value: number): number {
  return Math.round(value * MICROS) / MICROS;
}

/** Split a signed credit total across `count` parts so the parts sum exactly. */
export function allocateSignedCredits(totalSigned: number, count: number): number[] {
  if (count <= 0) return [];
  const sign = totalSigned < 0 ? -1 : 1;
  const micros = Math.round(Math.abs(totalSigned) * MICROS);
  const base = Math.floor(micros / count);
  let remainder = micros - base * count;
  return Array.from({ length: count }, () => {
    const share = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return (sign * share) / MICROS;
  });
}

export function buildEqualModelLines(
  totalSigned: number,
  models: Array<Omit<CreditSpendModelLine, "credits">>,
): CreditSpendModelLine[] {
  const shares = allocateSignedCredits(totalSigned, models.length);
  return models.map((model, index) => {
    const credits = shares[index] ?? 0;
    const samples = Math.max(1, model.sampleCount ?? 1);
    const unitCredits =
      model.unitCredits > 0
        ? model.unitCredits
        : roundCredits(Math.abs(credits) / samples);
    const { input1kTokens, output1kTokens, ...rest } = model;
    // A router has no rate to record; the report says "Rate not recorded".
    const rates = hasKnownPrice({ input1kTokens, output1kTokens }) ? { input1kTokens, output1kTokens } : {};
    return { ...rest, ...rates, credits, unitCredits };
  });
}

/** Rescale existing lines so their credits sum to `targetSum`. */
export function scaleModelLines(
  lines: CreditSpendModelLine[],
  targetSum: number,
): CreditSpendModelLine[] {
  if (lines.length === 0) return [];
  const weights = lines.map((line) => Math.abs(line.credits));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightSum === 0) {
    const shares = allocateSignedCredits(targetSum, lines.length);
    return lines.map((line, index) => ({ ...line, credits: shares[index] ?? 0 }));
  }
  const sign = targetSum < 0 ? -1 : 1;
  const targetMicros = Math.round(Math.abs(targetSum) * MICROS);
  const raw = weights.map((weight) => (targetMicros * weight) / weightSum);
  const floors = raw.map((value) => Math.floor(value));
  let remainder = targetMicros - floors.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac);
  for (const item of order) {
    if (remainder <= 0) break;
    floors[item.index] += 1;
    remainder -= 1;
  }
  return lines.map((line, index) => ({
    ...line,
    credits: (sign * (floors[index] ?? 0)) / MICROS,
  }));
}

export function selectChargeToReverse(
  charges: CreditUsageRecordDocument[],
  refunds: CreditUsageRecordDocument[],
): CreditUsageRecordDocument | undefined {
  const reversed = new Set(
    refunds
      .map((row) => row.reversesUsageId?.toString())
      .filter((id): id is string => Boolean(id)),
  );
  const open = charges.filter((row) => !reversed.has(row._id.toString()));
  const pool = open.length > 0 ? open : charges;
  return [...pool].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
}

export function refundLedgerOptions(
  charge: CreditUsageRecordDocument,
  refundAmount: number,
  extra: { benchmarkId?: CreditLedgerWriteOptions["benchmarkId"]; referenceId?: string } = {},
): CreditLedgerWriteOptions {
  const models = charge.models?.length
    ? scaleModelLines(
        charge.models.map((line) => ({ ...line, credits: -line.credits })),
        refundAmount,
      )
    : undefined;
  return {
    benchmarkId: extra.benchmarkId ?? charge.benchmarkId,
    referenceId: extra.referenceId ?? charge.referenceId,
    attribution: {
      activityId:
        charge.activityId ??
        charge.benchmarkId?.toString() ??
        charge.referenceId,
      ...(charge.teamId !== undefined ? { teamId: charge.teamId } : {}),
      ...(charge.projectId !== undefined ? { projectId: charge.projectId } : {}),
      ...(charge.createdBy ? { createdBy: charge.createdBy } : {}),
      ...(models && models.length > 0 ? { models } : {}),
      reversesUsageId: charge._id,
      spendReason: charge.reason,
    },
  };
}

import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import type { CreditUsageRecordDocument } from "../../../billing/workflows/accounts/billing.schema.js";
import {
  allocateSignedCredits,
  buildEqualModelLines,
  refundLedgerOptions,
  scaleModelLines,
  selectChargeToReverse,
} from "./credit-spend-lines.js";

describe("credit spend lines", () => {
  it("splits a charge so model lines sum to the signed total", () => {
    const shares = allocateSignedCredits(-10, 3);
    expect(shares.reduce((sum, value) => sum + value, 0)).toBeCloseTo(-10, 6);
    const lines = buildEqualModelLines(-10, [
      { displayName: "A", unitCredits: 0, sampleCount: 2 },
      { displayName: "B", unitCredits: 0, sampleCount: 2 },
      { displayName: "C", unitCredits: 1, sampleCount: 2 },
    ]);
    expect(lines.reduce((sum, line) => sum + line.credits, 0)).toBeCloseTo(-10, 6);
    expect(lines[2]?.unitCredits).toBe(1);
    expect(lines[0]?.unitCredits).toBeGreaterThan(0);
  });

  it("negates a charge onto a refund that nets to zero", () => {
    const chargeId = new ObjectId();
    const teamId = new ObjectId();
    const charge: CreditUsageRecordDocument = {
      _id: chargeId,
      organizationId: new ObjectId(),
      amount: -12,
      reason: "benchmark_run",
      benchmarkId: new ObjectId(),
      activityId: "eval-1",
      teamId,
      projectId: null,
      workspaceId: null,
      models: buildEqualModelLines(-12, [
        {
          modelId: "m1",
          displayName: "Alpha",
          unitCredits: 1,
          sampleCount: 4,
          input1kTokens: 0.01,
          output1kTokens: 0.03,
          currency: "USD",
          rateSource: "charge_time",
        },
        {
          modelId: "m2",
          displayName: "Beta",
          unitCredits: 1,
          sampleCount: 4,
          input1kTokens: 0.02,
          output1kTokens: 0.04,
          currency: "USD",
          rateSource: "charge_time",
        },
      ]),
      createdAt: new Date("2026-04-01T00:00:00Z"),
    };
    const options = refundLedgerOptions(charge, 12, {
      benchmarkId: charge.benchmarkId,
      referenceId: "eval-1",
    });
    const refunded = options.attribution?.models ?? [];
    expect(refunded.reduce((sum, line) => sum + line.credits, 0)).toBeCloseTo(12, 6);
    expect(
      (charge.models ?? []).reduce((sum, line) => sum + line.credits, 0) +
        refunded.reduce((sum, line) => sum + line.credits, 0),
    ).toBeCloseTo(0, 6);
    expect(options.attribution?.reversesUsageId).toEqual(chargeId);
    expect(options.attribution?.spendReason).toBe("benchmark_run");
    expect(options.attribution?.teamId).toEqual(teamId);
    expect(options.benchmarkId).toEqual(charge.benchmarkId);
  });

  it("does not reverse a charge that already has a refund link", () => {
    const first = chargeRow(new ObjectId());
    const second = chargeRow(new ObjectId());
    const picked = selectChargeToReverse(
      [first, second],
      [
        {
          ...chargeRow(new ObjectId()),
          amount: 6,
          reason: "refund",
          reversesUsageId: first._id,
        },
      ],
    );
    expect(picked?._id).toEqual(second._id);
  });

  it("keeps a partial refund sum exact", () => {
    const lines = scaleModelLines(
      [
        { displayName: "A", credits: 6, unitCredits: 1 },
        { displayName: "B", credits: 6, unitCredits: 1 },
      ],
      3,
    );
    expect(lines.reduce((sum, line) => sum + line.credits, 0)).toBeCloseTo(3, 6);
  });
});

function chargeRow(id: ObjectId): CreditUsageRecordDocument {
  return {
    _id: id,
    organizationId: new ObjectId(),
    amount: -6,
    reason: "quick_compare",
    createdAt: new Date(id.getTimestamp()),
  };
}

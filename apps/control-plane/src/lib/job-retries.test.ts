import { describe, expect, it } from "vitest";
import { DEFAULT_JOB_MAX_RETRIES, jobAttemptBudget } from "./job-retries";

describe("jobAttemptBudget", () => {
	it("uses two retries when a job leaves the field blank", () => {
		expect(DEFAULT_JOB_MAX_RETRIES).toBe(2);
		expect(jobAttemptBudget(undefined)).toBe(3);
		expect(jobAttemptBudget(null)).toBe(3);
	});

	it("keeps an explicit zero", () => {
		expect(jobAttemptBudget(0)).toBe(1);
		expect(jobAttemptBudget(4.8)).toBe(5);
	});
});

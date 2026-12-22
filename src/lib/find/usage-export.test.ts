import { describe, expect, it } from "vitest";
import { monthlyUsage, readUsageCsv } from "./usage-export";

const csv = (...lines: string[]) => lines.join("\n");

describe("readUsageCsv", () => {
	it("adds up daily rows, and does not count cached tokens twice when they are part of the input", () => {
		const read = readUsageCsv(csv(
			"start_time,end_time,start_time_iso,model,num_model_requests,input_tokens,output_tokens,input_cached_tokens",
			"1796083200,1796169600,2026-12-01T00:00:00+00:00,a,10,1000,200,900",
			"1796169600,1796256000,2026-12-02T00:00:00+00:00,,,,,",
			'1796256000,1796342400,2026-12-03T00:00:00+00:00,b,"1,010","5,000",300,0',
		));
		expect(read).toMatchObject({ requests: 1_020, inputTokens: 6_000, outputTokens: 500, days: 3, rows: 3 });
		expect(read.columns.inputTokens).toEqual(["input_tokens"]);
	});

	it("adds split input columns together, and leaves a missing request count empty", () => {
		const read = readUsageCsv(csv(
			"usage_date_utc,model_version,usage_input_tokens_no_cache,usage_input_tokens_cache_write_5m,usage_input_tokens_cache_write_1h,usage_input_tokens_cache_read,usage_output_tokens",
			"2026-12-01,a,100,20,3,1000,50",
			"2026-12-02,a,100,0,0,0,50",
		));
		expect(read).toMatchObject({ requests: null, inputTokens: 1_223, outputTokens: 100, days: 2 });
	});

	it("counts cache writes once when they are given as a whole and by duration", () => {
		const read = readUsageCsv(csv("uncached_input_tokens,cache_creation_input_tokens,cache_creation_5m_input_tokens,cache_read_input_tokens,output_tokens", "100,20,20,5,1"));
		expect(read.inputTokens).toBe(125);
	});

	it("adds cached tokens that are listed apart from the input", () => {
		expect(readUsageCsv(csv("requests,input_tokens,cache_read_input_tokens,output_tokens", "1,100,900,5")).inputTokens).toBe(1_000);
	});

	it("counts each request once in a log with a row per request", () => {
		const read = readUsageCsv(csv(
			"generation_id,created_at,tokens_prompt,tokens_completion",
			"g1,2026-12-01 09:00:00.1,100,10", "g2,2026-12-01 10:00:00.1,300,30", "g3,2026-12-03 10:00:00.1,200,20",
		));
		expect(read).toMatchObject({ requests: 3, inputTokens: 600, outputTokens: 60, days: 3 });
	});

	it("does not guess how many days monthly, single-date or ambiguous rows cover", () => {
		const days = (...dates: string[]) => readUsageCsv(csv("Date,Requests", ...dates.map((date) => `${date},5`))).days;
		expect(days("2026-11-01", "2026-12-01")).toBeNull();
		expect(days("2026-12-01")).toBeNull();
		expect(days("03/04/2026", "04/04/2026")).toBeNull();
	});

	it("uses the end dates of monthly rows when the file has them", () => {
		expect(readUsageCsv(csv("start_date,end_date,requests", "2026-10-01,2026-11-01,5", "2026-11-01,2026-12-01,5")).days).toBe(61);
	});

	it("leaves out a totals row", () => {
		expect(readUsageCsv(csv("date,requests", "2026-12-01,5", "2026-12-02,6", "Total,11"))).toMatchObject({ requests: 11, days: 2 });
	});

	it("refuses a file it can't use, and says why", () => {
		expect(() => readUsageCsv("date,cost_usd\n2026-12-01,4.20")).toThrow("No request or token columns");
		expect(() => readUsageCsv("date,requests")).toThrow("no usage rows");
		expect(() => readUsageCsv("date,requests\n2026-12-01,lots")).toThrow("Row 2");
		expect(() => readUsageCsv("date,requests\n2026-12-01,-3")).toThrow("Row 2");
	});
});

describe("monthlyUsage", () => {
	const totals = { requests: 3_100, inputTokens: 1_550_000, outputTokens: null, days: 31 };

	it("keeps a calendar month as it is and scales any other period to 30 days", () => {
		expect(monthlyUsage(totals)).toEqual({ requestsPerMonth: 3_100, inputTokensPerRequest: 500, outputTokensPerRequest: null });
		expect(monthlyUsage({ ...totals, days: 10 })?.requestsPerMonth).toBe(9_300);
		expect(monthlyUsage({ ...totals, days: 62 })?.requestsPerMonth).toBe(1_500);
	});

	it("waits for both the requests and the days", () => {
		expect(monthlyUsage({ ...totals, requests: null })).toBeNull();
		expect(monthlyUsage({ ...totals, days: null })).toBeNull();
	});
});

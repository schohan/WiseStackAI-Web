import { describe, expect, it } from "vitest";
import { formatDuration } from "./log-format";

describe("formatDuration", () => {
	it("never shows 60 seconds", () => {
		expect([null, 0, 999, 1_500, 59_940, 59_960, 60_000, 119_700, 125_000].map(formatDuration)).toEqual([
			"—", "0 ms", "999 ms", "1.5 s", "59.9 s", "1 min 0 s", "1 min 0 s", "2 min 0 s", "2 min 5 s",
		]);
	});
});

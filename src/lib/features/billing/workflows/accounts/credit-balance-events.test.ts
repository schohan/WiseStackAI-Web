import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CREDIT_REFRESH_MS, refreshCreditBalance, watchCreditBalance } from "./credit-balance-events";

const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
const request = vi.fn();
const answer = (balance: number) => ({ ok: true, json: async () => ({ balance, level: "ok" }) });
const settle = () => vi.advanceTimersByTimeAsync(0);
let stops: Array<() => void> = [];

function watch(orgId = "org") {
	const seen: number[] = [];
	const stop = watchCreditBalance(orgId, ({ balance }) => seen.push(balance));
	stops.push(stop);
	return { seen, stop };
}

function show(state: "visible" | "hidden") {
	page.visibilityState = state;
	page.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
	vi.useFakeTimers();
	page.visibilityState = "visible";
	request.mockReset().mockResolvedValue(answer(100));
	vi.stubGlobal("document", page);
	vi.stubGlobal("fetch", request);
});
afterEach(() => {
	for (const stop of stops) stop();
	stops = [];
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("the live credit balance", () => {
	it("shares one request between everything that shows it, and tells only about changes", async () => {
		const first = watch();
		const second = watch();
		await settle();
		expect(request).toHaveBeenCalledTimes(1);
		await refreshCreditBalance();
		expect([first.seen, second.seen]).toEqual([[100], [100]]);
		const late = watch();
		await settle();
		expect(late.seen).toEqual([100]);
	});

	it("reads again every minute, but not while the tab is hidden", async () => {
		const { seen } = watch();
		await settle();
		request.mockResolvedValue(answer(2_600));
		await vi.advanceTimersByTimeAsync(CREDIT_REFRESH_MS);
		expect(seen).toEqual([100, 2_600]);

		show("hidden");
		request.mockResolvedValue(answer(50));
		await vi.advanceTimersByTimeAsync(CREDIT_REFRESH_MS * 5);
		expect(request).toHaveBeenCalledTimes(2);
		show("visible");
		await settle();
		expect(seen).toEqual([100, 2_600, 50]);
	});

	it("asks again after a request that was already on its way when credits changed", async () => {
		let reply = (_: unknown) => {};
		request.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
		const { seen } = watch();
		request.mockResolvedValue(answer(90));
		const refreshed = refreshCreditBalance();
		reply(answer(100));
		await refreshed;
		expect(seen).toEqual([100, 90]);
		expect(request).toHaveBeenCalledTimes(2);
	});

	it("keeps the last balance when a refresh fails", async () => {
		const { seen } = watch();
		await settle();
		request.mockRejectedValueOnce(new Error("offline"));
		await refreshCreditBalance();
		request.mockResolvedValueOnce({ ok: false });
		await refreshCreditBalance();
		expect(seen).toEqual([100]);
	});

	it("stops asking when nothing shows it", async () => {
		const { stop } = watch();
		await settle();
		stop();
		await vi.advanceTimersByTimeAsync(CREDIT_REFRESH_MS * 3);
		await refreshCreditBalance();
		expect(request).toHaveBeenCalledTimes(1);
	});
});

import { describe, expect, it } from "vitest";
import {
	CREDIT_BALANCE_EVENT,
	publishCreditBalance,
	readCreditBalanceEvent,
} from "./credit-balance-events";

describe("credit balance events", () => {
	it("reads a finite balance from the credit event", () => {
		const event = new CustomEvent(CREDIT_BALANCE_EVENT, {
			detail: { balance: 21000 },
		});
		expect(readCreditBalanceEvent(event)).toBe(21000);
	});

	it("ignores events without a numeric balance", () => {
		expect(readCreditBalanceEvent(new Event("click"))).toBeNull();
		expect(
			readCreditBalanceEvent(
				new CustomEvent(CREDIT_BALANCE_EVENT, { detail: { balance: "21000" } }),
			),
		).toBeNull();
	});

	it("publishes the new balance on the window", () => {
		const target = new EventTarget();
		const previous = globalThis.window;
		globalThis.window = target as unknown as Window & typeof globalThis;
		const received: number[] = [];
		const onBalance = (event: Event) => {
			const balance = readCreditBalanceEvent(event);
			if (balance !== null) received.push(balance);
		};
		target.addEventListener(CREDIT_BALANCE_EVENT, onBalance);
		publishCreditBalance(21000);
		publishCreditBalance(Number.NaN);
		target.removeEventListener(CREDIT_BALANCE_EVENT, onBalance);
		globalThis.window = previous;
		expect(received).toEqual([21000]);
	});
});

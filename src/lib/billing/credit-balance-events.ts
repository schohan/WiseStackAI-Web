export const CREDIT_BALANCE_EVENT = "wisestack:credit-balance";

export function publishCreditBalance(balance: number): void {
	if (typeof window === "undefined" || !Number.isFinite(balance)) return;
	window.dispatchEvent(
		new CustomEvent(CREDIT_BALANCE_EVENT, { detail: { balance } }),
	);
}

export function readCreditBalanceEvent(event: Event): number | null {
	if (!(event instanceof CustomEvent)) return null;
	const balance = (event as CustomEvent<{ balance?: unknown }>).detail?.balance;
	return typeof balance === "number" && Number.isFinite(balance) ? balance : null;
}

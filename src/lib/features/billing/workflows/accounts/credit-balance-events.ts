/**
 * The organization's credit balance in the browser, shared by everything on the page that shows it.
 * It is read again every minute while the tab is visible, when someone returns to the tab, and when
 * a page calls `refreshCreditBalance` because credits were spent or added.
 */
import type { CreditLevel } from "./credit-level";

export interface LiveCredits {
	balance: number;
	level: CreditLevel;
}

export const CREDIT_REFRESH_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

type Listener = (credits: LiveCredits) => void;

class CreditFeed {
	readonly listeners = new Set<Listener>();
	current: LiveCredits | null = null;
	private timer: ReturnType<typeof setInterval> | undefined;
	private running: Promise<void> | null = null;
	private again = false;

	constructor(private orgId: string) {}

	start() {
		this.timer = setInterval(this.whenVisible, CREDIT_REFRESH_MS);
		document.addEventListener("visibilitychange", this.whenVisible);
		void this.refresh();
	}

	stop() {
		clearInterval(this.timer);
		document.removeEventListener("visibilitychange", this.whenVisible);
	}

	private whenVisible = () => {
		if (document.visibilityState === "visible") void this.refresh();
	};

	/** One request at a time. One already on its way may miss the latest change, so another follows it. */
	refresh(): Promise<void> {
		if (this.running) {
			this.again = true;
			return this.running;
		}
		this.running = (async () => {
			do {
				this.again = false;
				await this.read();
			} while (this.again);
			this.running = null;
		})();
		return this.running;
	}

	private async read() {
		try {
			const res = await fetch(`/api/orgs/${this.orgId}/billing/balance`, {
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
			if (!res.ok) return;
			const next = (await res.json()) as LiveCredits;
			if (next.balance === this.current?.balance && next.level === this.current.level) return;
			this.current = next;
			for (const listener of this.listeners) listener(next);
		} catch {
			// Keep the last balance; the next refresh tries again.
		}
	}
}

const feeds = new Map<string, CreditFeed>();

/** Calls `listener` with the balance now and whenever it changes. Returns the stop function. */
export function watchCreditBalance(orgId: string, listener: Listener): () => void {
	let feed = feeds.get(orgId);
	if (!feed) {
		feed = new CreditFeed(orgId);
		feeds.set(orgId, feed);
		feed.start();
	}
	const watched = feed;
	watched.listeners.add(listener);
	// Later, so a component's effect doesn't track what its listener reads.
	queueMicrotask(() => {
		if (watched.current && watched.listeners.has(listener)) listener(watched.current);
	});
	return () => {
		watched.listeners.delete(listener);
		if (watched.listeners.size > 0 || feeds.get(orgId) !== watched) return;
		watched.stop();
		feeds.delete(orgId);
	};
}

/** Credits were spent, returned or added here: show the new balance now. */
export async function refreshCreditBalance(): Promise<void> {
	await Promise.all([...feeds.values()].map((feed) => feed.refresh()));
}

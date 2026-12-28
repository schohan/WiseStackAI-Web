/**
 * The organization's credit balance in the browser, shared by everything on the page that shows it.
 * It is read again every minute while the tab is visible, when someone returns to the tab, and when
 * a page calls `refreshCreditBalance` because credits were spent or added.
 */
import type { CreditRequestScope, SpendableCredits } from "./credit-limit-view";

export interface LiveCredits extends SpendableCredits {
	/** May add credits and change limits. */
	canManage: boolean;
	/** Can spend, and may ask an organization admin for more. */
	canRequest: boolean;
	/** What this person already asked for and is waiting on. */
	requested: CreditRequestScope[];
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

	constructor(private url: string) {}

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
			const res = await fetch(this.url, {
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
			if (!res.ok) return;
			const next = (await res.json()) as LiveCredits;
			if (JSON.stringify(next) === JSON.stringify(this.current)) return;
			this.current = next;
			for (const listener of this.listeners) listener(next);
		} catch {
			// Keep the last balance; the next refresh tries again.
		}
	}
}

const feeds = new Map<string, CreditFeed>();

/**
 * Calls `listener` with the balance and limits now and whenever they change. Name the project a page
 * spends in, so its limit counts too. Returns the stop function.
 */
export function watchCreditBalance(orgId: string, listener: Listener, projectId?: string | null): () => void {
	const url = `/api/orgs/${orgId}/billing/balance${projectId ? `?projectId=${projectId}` : ""}`;
	let feed = feeds.get(url);
	if (!feed) {
		feed = new CreditFeed(url);
		feeds.set(url, feed);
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
		if (watched.listeners.size > 0 || feeds.get(url) !== watched) return;
		watched.stop();
		feeds.delete(url);
	};
}

/** Credits were spent, returned or added here: show the new balance now. */
export async function refreshCreditBalance(): Promise<void> {
	await Promise.all([...feeds.values()].map((feed) => feed.refresh()));
}

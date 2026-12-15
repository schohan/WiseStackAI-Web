/**
 * App-wide "something is happening" feedback, so no action is silent.
 *
 * Wraps window.fetch once per page:
 * - Same-origin writes (POST, PUT, PATCH, DELETE), and any same-origin request that starts
 *   within CLICK_WINDOW_MS of a button click or form submit, mark the page busy:
 *   `<html data-busy>` shows a progress bar along the top and the progress cursor.
 * - The button that started the request gets `data-auto-busy`, which shows a spinner on it
 *   (same look as `aria-busy="true"`).
 * - Reads that no click started (polling, estimates, live updates) are left alone.
 * - Nothing shows for requests that finish within SHOW_AFTER_MS.
 *
 * Buttons that run long work beyond one request (drafting, a job that polls) still set
 * `aria-busy` themselves. Styles are in styles/components.css under "Busy feedback".
 */

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
export const SHOW_AFTER_MS = 200;
export const CLICK_WINDOW_MS = 1000;
const PAGE_BUSY = "data-busy";
const BUTTON_BUSY = "data-auto-busy";
const INSTALLED = Symbol.for("wisestack.pendingRequests");

interface BusyTarget {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

function requestMethod(input: RequestInfo | URL, init: RequestInit | undefined): string {
  return (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
}

export function isSameOrigin(input: RequestInfo | URL, origin: string): boolean {
  const raw = input instanceof Request ? input.url : input instanceof URL ? input.href : String(input);
  try {
    return new URL(raw, origin).origin === origin;
  } catch {
    return false;
  }
}

export function isWrite(input: RequestInfo | URL, init: RequestInit | undefined): boolean {
  return MUTATING_METHODS.has(requestMethod(input, init));
}

/** Counts requests per target and sets `attribute` once one has run for `delayMs`. */
export function createBusyCounter(attribute: string, delayMs = SHOW_AFTER_MS) {
  const state = new Map<BusyTarget, { count: number; timer?: ReturnType<typeof setTimeout> }>();

  return {
    begin(target: BusyTarget) {
      const entry = state.get(target) ?? { count: 0 };
      entry.count += 1;
      if (entry.count === 1) {
        entry.timer = setTimeout(() => target.setAttribute(attribute, ""), delayMs);
      }
      state.set(target, entry);
    },
    end(target: BusyTarget) {
      const entry = state.get(target);
      if (!entry) return;
      entry.count -= 1;
      if (entry.count <= 0) {
        clearTimeout(entry.timer);
        target.removeAttribute(attribute);
        state.delete(target);
      }
    },
    count(target: BusyTarget) {
      return state.get(target)?.count ?? 0;
    },
  };
}

export function installPendingRequestIndicator(win: Window & typeof globalThis = window): void {
  const marked = win as unknown as Record<symbol, boolean>;
  if (marked[INSTALLED]) return;
  marked[INSTALLED] = true;

  const doc = win.document;
  const page = createBusyCounter(PAGE_BUSY);
  const buttons = createBusyCounter(BUTTON_BUSY);
  let lastActivated: { button: HTMLButtonElement; at: number } | null = null;

  const remember = (button: Element | null | undefined) => {
    if (button instanceof win.HTMLButtonElement) lastActivated = { button, at: win.performance.now() };
  };
  doc.addEventListener("click", (event) => remember((event.target as Element | null)?.closest?.("button")), true);
  doc.addEventListener("submit", (event) => remember((event as SubmitEvent).submitter), true);

  const recentButton = (): HTMLButtonElement | null => {
    if (!lastActivated) return null;
    if (win.performance.now() - lastActivated.at > CLICK_WINDOW_MS) return null;
    return lastActivated.button.isConnected ? lastActivated.button : null;
  };

  const originalFetch = win.fetch.bind(win);
  win.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isSameOrigin(input, win.location.origin)) return originalFetch(input, init);
    const button = recentButton();
    if (!button && !isWrite(input, init)) return originalFetch(input, init);

    page.begin(doc.documentElement);
    if (button) buttons.begin(button);
    return originalFetch(input, init).finally(() => {
      page.end(doc.documentElement);
      if (button) buttons.end(button);
    });
  };
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBusyCounter, isSameOrigin, isWrite } from "./pending-requests";

const ORIGIN = "http://localhost:4321";

/** jsdom is a dev dependency without bundled types; declare the one class these tests use. */
type JsdomModule = { JSDOM: new (html: string, options: { url: string }) => { window: unknown } };
const JSDOM_MODULE: string = "jsdom";
const loadJsdom = () => import(/* @vite-ignore */ JSDOM_MODULE) as Promise<JsdomModule>;

describe("request classification", () => {
  it("treats POST, PUT, PATCH and DELETE as writes", () => {
    expect(isWrite("/api/x", { method: "POST" })).toBe(true);
    expect(isWrite("/api/x", { method: "delete" })).toBe(true);
    expect(isWrite(new Request(`${ORIGIN}/api/x`, { method: "PATCH" }), undefined)).toBe(true);
  });

  it("treats GET as a read, so polling and estimates don't flicker the bar", () => {
    expect(isWrite("/api/orgs/1/quick-compare/estimate", undefined)).toBe(false);
    expect(isWrite("/api/x", { method: "GET" })).toBe(false);
  });

  it("only tracks this site's requests", () => {
    expect(isSameOrigin("/api/x", ORIGIN)).toBe(true);
    expect(isSameOrigin(`${ORIGIN}/api/x`, ORIGIN)).toBe(true);
    expect(isSameOrigin("https://api.stripe.com/v1/x", ORIGIN)).toBe(false);
  });
});

describe("createBusyCounter", () => {
  const fakeTarget = () => {
    const attrs = new Set<string>();
    return {
      attrs,
      setAttribute: (n: string) => void attrs.add(n),
      removeAttribute: (n: string) => void attrs.delete(n),
    };
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("stays quiet for requests faster than the delay", () => {
    const counter = createBusyCounter("data-busy", 200);
    const target = fakeTarget();
    counter.begin(target);
    vi.advanceTimersByTime(150);
    counter.end(target);
    vi.advanceTimersByTime(500);
    expect(target.attrs.has("data-busy")).toBe(false);
  });

  it("shows busy for slow requests until the last one finishes", () => {
    const counter = createBusyCounter("data-busy", 200);
    const target = fakeTarget();
    counter.begin(target);
    counter.begin(target);
    vi.advanceTimersByTime(200);
    expect(target.attrs.has("data-busy")).toBe(true);
    counter.end(target);
    expect(target.attrs.has("data-busy")).toBe(true);
    counter.end(target);
    expect(target.attrs.has("data-busy")).toBe(false);
    expect(counter.count(target)).toBe(0);
  });

  it("tracks each button on its own", () => {
    const counter = createBusyCounter("data-auto-busy", 0);
    const a = fakeTarget();
    const b = fakeTarget();
    counter.begin(a);
    counter.begin(b);
    vi.advanceTimersByTime(0);
    counter.end(a);
    expect(a.attrs.has("data-auto-busy")).toBe(false);
    expect(b.attrs.has("data-auto-busy")).toBe(true);
  });
});

describe("installPendingRequestIndicator (in a browser page)", () => {
  it("marks the page and the clicked button busy while a slow request runs", async () => {
    const { JSDOM } = await loadJsdom();
    const dom = new JSDOM(`<button id="go">Go</button><button id="other">Other</button>`, { url: ORIGIN });
    const win = dom.window as unknown as Window & typeof globalThis;
    let finish!: (r: Response) => void;
    win.fetch = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)));

    const { installPendingRequestIndicator, SHOW_AFTER_MS } = await import("./pending-requests");
    vi.useFakeTimers();
    installPendingRequestIndicator(win);

    const go = win.document.getElementById("go")!;
    const other = win.document.getElementById("other")!;
    go.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
    const pending = win.fetch("/api/orgs/1/datasets", { method: "POST" });

    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(win.document.documentElement.hasAttribute("data-busy")).toBe(true);
    expect(go.hasAttribute("data-auto-busy")).toBe(true);
    expect(other.hasAttribute("data-auto-busy")).toBe(false);

    finish(new Response("{}"));
    await pending;
    expect(win.document.documentElement.hasAttribute("data-busy")).toBe(false);
    expect(go.hasAttribute("data-auto-busy")).toBe(false);
  });

  it("leaves background reads alone", async () => {
    const { JSDOM } = await loadJsdom();
    const dom = new JSDOM(`<p>page</p>`, { url: ORIGIN });
    const win = dom.window as unknown as Window & typeof globalThis;
    win.fetch = vi.fn(() => new Promise<Response>(() => {}));

    const { installPendingRequestIndicator, SHOW_AFTER_MS } = await import("./pending-requests");
    vi.useFakeTimers();
    installPendingRequestIndicator(win);
    void win.fetch("/api/orgs/1/quick-compare/abc");
    vi.advanceTimersByTime(SHOW_AFTER_MS * 5);
    expect(win.document.documentElement.hasAttribute("data-busy")).toBe(false);
  });
});

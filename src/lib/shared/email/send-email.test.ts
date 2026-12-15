import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmail } from "./send-email";

const message = { to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", label: "test", consoleDetails: { link: "http://x" } };

describe("sendEmail", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("prints instead of sending when email is off, and says so", async () => {
    vi.stubEnv("USE_REAL_EMAIL_SERVICE", "false");
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const outcome = await sendEmail(message);
    expect(outcome.status).toBe("not_sent");
    expect(log.mock.calls[0][1]).toMatchObject({ to: "a@example.com", link: "http://x" });
  });

  it("reports a missing API key as a failure", async () => {
    vi.stubEnv("USE_REAL_EMAIL_SERVICE", "true");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await sendEmail(message)).toEqual({ status: "failed", reason: "The email service isn't configured." });
  });

  it("sends from EMAIL_FROM and returns the provider id; reports refusals and outages", async () => {
    vi.stubEnv("USE_REAL_EMAIL_SERVICE", "true");
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Acme <ops@acme.test>");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ok = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }));
    expect(await sendEmail(message, ok as unknown as typeof fetch)).toEqual({ status: "sent", providerId: "msg_1" });
    const sent = JSON.parse(String(ok.mock.calls[0][1]?.body));
    expect(sent).toMatchObject({ from: "Acme <ops@acme.test>", to: ["a@example.com"], subject: "Hi" });
    expect(JSON.stringify(sent)).not.toContain("http://x");

    const refused = vi.fn(async () => new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 }));
    const outcome = await sendEmail(message, refused as unknown as typeof fetch);
    expect(outcome).toEqual({ status: "failed", reason: "The email service refused the message (403: domain not verified)." });

    const down = vi.fn(async () => {
      throw new Error("ECONNRESET");
    });
    expect((await sendEmail(message, down as unknown as typeof fetch)).status).toBe("failed");
  });

  it("posts to Resend by default", async () => {
    vi.stubEnv("USE_REAL_EMAIL_SERVICE", "true");
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_API_URL", "");
    const ok = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}", { status: 200 }));
    await sendEmail(message, ok as unknown as typeof fetch);
    expect(ok.mock.calls[0][0]).toBe("https://api.resend.com/emails");
  });

  it("posts to EMAIL_API_URL and works without an API key", async () => {
    vi.stubEnv("USE_REAL_EMAIL_SERVICE", "true");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_API_URL", "http://localhost:3030/");
    const ok = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ id: "m1" }), { status: 200 }));
    expect(await sendEmail(message, ok as unknown as typeof fetch)).toEqual({ status: "sent", providerId: "m1" });
    expect(ok.mock.calls[0][0]).toBe("http://localhost:3030/emails");
    expect(ok.mock.calls[0][1]?.headers).not.toHaveProperty("Authorization");
  });
});

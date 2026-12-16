import { email as emailConfig } from "../../config";

/**
 * The one place emails leave the app. Sends through the Resend API (or a Resend-compatible server set via
 * EMAIL_API_URL) when USE_REAL_EMAIL_SERVICE is on, otherwise prints to the server console. Never throws: callers record the outcome instead.
 */

export type EmailOutcome =
  | { status: "sent"; providerId?: string }
  | { status: "not_sent"; reason: string }
  | { status: "failed"; reason: string };

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  /** Plain-text part, for clients that don't show HTML. */
  text?: string;
  /** Short label for logs, e.g. "invite". */
  label: string;
  /** Printed only in console mode (local development), e.g. the link the email carries. */
  consoleDetails?: Record<string, string>;
}

type Fetch = typeof fetch;

export async function sendEmail(message: OutgoingEmail, fetchImpl: Fetch = fetch): Promise<EmailOutcome> {
  if (!emailConfig.useRealEmailService) {
    console.log(`[email:${message.label} (console only)]`, { subject: message.subject, to: message.to, ...message.consoleDetails });
    return { status: "not_sent", reason: "Email sending is off in this environment (USE_REAL_EMAIL_SERVICE)." };
  }
  const apiKey = emailConfig.resendApiKey;
  // A custom EMAIL_API_URL (local mail server) may not need a key; real Resend always does.
  if (!apiKey && !emailConfig.usesCustomApiUrl) {
    console.warn(`[email:${message.label}] USE_REAL_EMAIL_SERVICE is on but RESEND_API_KEY is not set.`);
    return { status: "failed", reason: "The email service isn't configured." };
  }
  try {
    const res = await fetchImpl(`${emailConfig.apiUrl}/emails`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({ from: emailConfig.from, to: [message.to], subject: message.subject, html: message.html, ...(message.text ? { text: message.text } : {}) }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      console.error(`[email:${message.label}] Resend API error`, res.status);
      return { status: "failed", reason: `The email service refused the message (${res.status}${body.message ? `: ${body.message}` : ""}).` };
    }
    return { status: "sent", ...(body.id ? { providerId: body.id } : {}) };
  } catch (err) {
    console.error(`[email:${message.label}] Failed to send`, err instanceof Error ? err.message : err);
    return { status: "failed", reason: "The email service couldn't be reached." };
  }
}

export function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

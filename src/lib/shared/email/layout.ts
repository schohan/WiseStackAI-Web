import { escapeHtml } from "./send-email";

/**
 * The one look every WiseStack AI email shares: a branded header, a white card with a heading,
 * body text and an optional button, then small print. Table-based with inline styles so it
 * renders the same in Gmail, Outlook and Apple Mail. Also builds the plain-text part.
 *
 * Content is plain text; renderEmail escapes it. Mark a phrase bold with `{ bold: "..." }`.
 */

export type Inline = string | { bold: string };
export type Paragraph = string | Inline[];

export interface EmailContent {
  /** Inbox preview text shown after the subject. Not visible in the body. */
  preheader: string;
  heading: string;
  paragraphs: Paragraph[];
  action?: { label: string; url: string };
  /** Smaller text under the button, e.g. when a link expires. */
  notes?: Paragraph[];
  /** Why the recipient got this email; shown under the card. */
  footer: Paragraph;
}

export interface RenderedEmail {
  html: string;
  text: string;
}

const BRAND = "WiseStack AI";
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const C = {
  page: "#f4f5f7",
  card: "#ffffff",
  border: "#e5e7eb",
  heading: "#111827",
  body: "#374151",
  muted: "#6b7280",
  faint: "#9ca3af",
  button: "#111827",
  link: "#2563eb",
};

function inlines(p: Paragraph): Inline[] {
  return typeof p === "string" ? [p] : p;
}

function paragraphHtml(p: Paragraph): string {
  return inlines(p)
    .map((part) => (typeof part === "string" ? escapeHtml(part) : `<strong style="color:${C.heading};font-weight:600;">${escapeHtml(part.bold)}</strong>`))
    .join("");
}

function paragraphText(p: Paragraph): string {
  return inlines(p)
    .map((part) => (typeof part === "string" ? part : part.bold))
    .join("");
}

export function renderEmail(content: EmailContent): RenderedEmail {
  return { html: renderHtml(content), text: renderText(content) };
}

function renderHtml(content: EmailContent): string {
  const p = (text: Paragraph, style: string) => `<p style="margin:0 0 16px;${style}">${paragraphHtml(text)}</p>`;
  const body = content.paragraphs.map((text) => p(text, `font-size:15px;line-height:24px;color:${C.body};`)).join("\n");
  const notes = (content.notes ?? []).map((text) => p(text, `font-size:13px;line-height:20px;color:${C.muted};`)).join("\n");
  const url = content.action ? escapeHtml(content.action.url) : "";
  const action = content.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
  <tr><td style="border-radius:6px;background:${C.button};">
    <a href="${url}" target="_blank" style="display:inline-block;padding:12px 24px;font-family:${FONT};font-size:15px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:6px;">${escapeHtml(content.action.label)}</a>
  </td></tr>
</table>`
    : "";
  const fallback = content.action
    ? `<tr><td style="padding:20px 40px 32px;border-top:1px solid ${C.border};">
  <p style="margin:0 0 6px;font-size:12px;line-height:18px;color:${C.muted};">If the button doesn't work, copy this link into your browser:</p>
  <p style="margin:0;font-size:12px;line-height:18px;word-break:break-all;"><a href="${url}" target="_blank" style="color:${C.link};text-decoration:underline;">${url}</a></p>
</td></tr>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light" />
<title>${escapeHtml(content.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};font-family:${FONT};-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page};">
<tr><td align="center" style="padding:40px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
    <tr><td style="padding:0 4px 20px;font-family:${FONT};font-size:18px;font-weight:700;letter-spacing:-0.2px;color:${C.heading};">${BRAND}</td></tr>
    <tr><td style="background:${C.card};border:1px solid ${C.border};border-radius:8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-family:${FONT};">
        <tr><td style="padding:36px 40px ${content.action ? "8px" : "20px"};">
          <h1 style="margin:0 0 20px;font-size:22px;line-height:30px;font-weight:600;color:${C.heading};">${escapeHtml(content.heading)}</h1>
${body}
${action}
${notes}
        </td></tr>
${fallback}
      </table>
    </td></tr>
    <tr><td style="padding:24px 4px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint};">
      <p style="margin:0 0 8px;">${paragraphHtml(content.footer)}</p>
      <p style="margin:0;">&copy; ${new Date().getFullYear()} ${BRAND}</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

function renderText(content: EmailContent): string {
  const blocks = [content.heading, ...content.paragraphs.map(paragraphText)];
  if (content.action) blocks.push(`${content.action.label}: ${content.action.url}`);
  blocks.push(...(content.notes ?? []).map(paragraphText));
  blocks.push("—", paragraphText(content.footer), BRAND);
  return `${blocks.join("\n\n")}\n`;
}

/** e.g. "December 23, 2026". */
export function formatEmailDate(date: Date): string {
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

/** e.g. "December 16, 2026 at 2:05 PM UTC". */
export function formatEmailDateTime(date: Date): string {
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return `${formatEmailDate(date)} at ${time} UTC`;
}

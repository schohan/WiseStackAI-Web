import { email as emailConfig } from "../../config";

const FROM = "WiseStack AI <onboarding@resend.dev>";

export interface SendPasswordResetLinkEmailParams {
  to: string;
  resetUrl: string;
}

export interface SendPasswordChangedEmailParams {
  to: string;
  changedAt: Date;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Sends via Resend when USE_REAL_EMAIL_SERVICE is on, otherwise logs to the console.
 * Does not throw; a failed send must not roll back a password change.
 */
async function deliverEmail(
  label: string,
  to: string,
  subject: string,
  html: string,
  logFields: Record<string, string>,
): Promise<void> {
  if (!emailConfig.useRealEmailService) {
    console.log(`[${label} (console only)]`, { subject, to, ...logFields });
    return;
  }

  const apiKey = emailConfig.resendApiKey;
  if (!apiKey) {
    console.warn(
      `[${label}] USE_REAL_EMAIL_SERVICE is true but RESEND_API_KEY is not set. Email not sent to`,
      to,
    );
    return;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      console.error(`[${label}] Resend API error`, res.status, errBody);
    }
  } catch (err) {
    console.error(`[${label}] Failed to send`, err);
  }
}

/** Email that contains the Better Auth reset link. The link is not a password. */
export async function sendPasswordResetLinkEmail(
  params: SendPasswordResetLinkEmailParams,
): Promise<void> {
  const resetUrl = escapeHtml(params.resetUrl);
  const html = `<p>A password reset was requested for your WiseStack AI account.</p>
<p><a href="${resetUrl}">Choose a new password</a></p>
<p>If you did not expect this, you can ignore this email. Your password will stay the same until you open the link and set a new one.</p>`;

  await deliverEmail(
    "Password reset link",
    params.to,
    "Reset your WiseStack AI password",
    html,
    { resetUrl: params.resetUrl },
  );
}

/** Notice that a password already changed. Does not include the password or a reset link. */
export async function sendPasswordChangedEmail(
  params: SendPasswordChangedEmailParams,
): Promise<void> {
  const changedAt = params.changedAt.toISOString();
  const html = `<p>The password for your WiseStack AI account was changed at ${escapeHtml(changedAt)}.</p>
<p>If you did not make this change, contact your organization administrator.</p>`;

  await deliverEmail(
    "Password changed",
    params.to,
    "Your WiseStack AI password was changed",
    html,
    { changedAt },
  );
}

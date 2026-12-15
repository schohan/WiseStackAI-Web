import { escapeHtml, sendEmail } from "./send-email";

export interface SendPasswordResetLinkEmailParams {
  to: string;
  resetUrl: string;
}

export interface SendPasswordChangedEmailParams {
  to: string;
  changedAt: Date;
}


/** Does not throw; a failed send must not roll back a password change. */
async function deliverEmail(
  label: string,
  to: string,
  subject: string,
  html: string,
  consoleDetails: Record<string, string>,
): Promise<void> {
  await sendEmail({ to, subject, html, label, consoleDetails });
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

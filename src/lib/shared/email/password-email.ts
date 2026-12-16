import { sendEmail } from "./send-email";
import { formatEmailDateTime, renderEmail } from "./layout";
import { authPublicBaseURL, auth } from "../../config";

export interface SendPasswordResetLinkEmailParams {
  to: string;
  resetUrl: string;
}

export interface SendPasswordChangedEmailParams {
  to: string;
  changedAt: Date;
}

/** Email that contains the Better Auth reset link. The link is not a password. Does not throw. */
export async function sendPasswordResetLinkEmail(
  params: SendPasswordResetLinkEmailParams,
): Promise<void> {
  const rendered = renderEmail({
    preheader: "Use this link to choose a new password for your WiseStack AI account.",
    heading: "Reset your password",
    paragraphs: [
      ["We received a request to reset the password for the WiseStack AI account linked to ", { bold: params.to }, "."],
      "Select the button below to choose a new password.",
    ],
    action: { label: "Reset password", url: params.resetUrl },
    notes: [
      "For your security, this link expires in 1 hour and can be used only once.",
      "If you didn't request a password reset, you can ignore this email. Your password won't change.",
    ],
    footer: `This email was sent to ${params.to} because a password reset was requested for this address.`,
  });
  await sendEmail({
    to: params.to,
    subject: "Reset your WiseStack AI password",
    ...rendered,
    label: "Password reset link",
    consoleDetails: { resetUrl: params.resetUrl },
  });
}

/**
 * Notice that a password already changed. Carries no password or reset token; the button only
 * opens the page where the owner can request a reset. Does not throw; a failed send must not
 * roll back a password change.
 */
export async function sendPasswordChangedEmail(
  params: SendPasswordChangedEmailParams,
): Promise<void> {
  const changedAt = formatEmailDateTime(params.changedAt);
  const resetPage = `${(authPublicBaseURL ?? auth.baseURL).replace(/\/$/, "")}/reset-password`;
  const rendered = renderEmail({
    preheader: "The password for your WiseStack AI account was just changed.",
    heading: "Your password was changed",
    paragraphs: [
      ["The password for the WiseStack AI account linked to ", { bold: params.to }, ` was changed on ${changedAt}.`],
      "If you made this change, no further action is needed.",
      "If you didn't, reset your password right away and let your organization's administrator know.",
    ],
    action: { label: "Reset password", url: resetPage },
    footer: `This security notice was sent to ${params.to}. We send it whenever your account password changes.`,
  });
  await sendEmail({
    to: params.to,
    subject: "Your WiseStack AI password was changed",
    ...rendered,
    label: "Password changed",
    consoleDetails: { changedAt: params.changedAt.toISOString() },
  });
}

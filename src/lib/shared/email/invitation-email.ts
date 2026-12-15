import { sendEmail, type EmailOutcome } from "./send-email";
import { fillPlaceholders } from "../../../templates/onboarding/render";
import { INVITE_TO_JOIN_HTML } from "../../../templates/onboarding/invite-to-join.embed";

const SUBJECT = "You're invited to join WiseStack AI";

export interface SendInvitationEmailParams {
  to: string;
  organizationName: string;
  role: string;
  inviteUrl: string;
  inviterName?: string;
  expiresAt?: Date;
}

/**
 * Renders the invite-to-join template and sends it. Never throws; the outcome says whether the
 * email went out, so the invite can show it.
 */
export async function sendInvitationEmail(params: SendInvitationEmailParams): Promise<EmailOutcome> {
  const inviterLine = params.inviterName
    ? `${params.inviterName} sent you this invitation.`
    : "";
  const expiresAtFormatted = params.expiresAt
    ? params.expiresAt.toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";
  const expiresLine = expiresAtFormatted
    ? `This invite is valid until ${expiresAtFormatted}.`
    : "";

  const data: Record<string, string | undefined> = {
    inviteeEmail: params.to,
    organizationName: params.organizationName,
    role: params.role,
    inviteUrl: params.inviteUrl,
    inviterLine,
    expiresLine,
  };

  const html = fillPlaceholders(INVITE_TO_JOIN_HTML, data);
  return sendEmail({ to: params.to, subject: SUBJECT, html, label: "invite", consoleDetails: { inviteUrl: params.inviteUrl } });
}

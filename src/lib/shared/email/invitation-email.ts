import { email as emailConfig } from "../../config";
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
 * Renders the invite-to-join template and either sends it (when USE_REAL_EMAIL_SERVICE is true
 * and RESEND_API_KEY is set) or prints the email to the server console.
 * Does not throw; logs errors and returns.
 */
export async function sendInvitationEmail(params: SendInvitationEmailParams): Promise<void> {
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

  if (!emailConfig.useRealEmailService) {
    console.log("[Invitation email (console only)]", {
      subject: SUBJECT,
      to: params.to,
      organizationName: params.organizationName,
      role: params.role,
      inviteUrl: params.inviteUrl,
    });
    console.log("[Invitation email HTML preview]\n" + html.slice(0, 500) + (html.length > 500 ? "\n..." : ""));
    return;
  }

  const apiKey = emailConfig.resendApiKey;
  if (!apiKey) {
    console.warn(
      "[Invitation email] USE_REAL_EMAIL_SERVICE is true but RESEND_API_KEY is not set. Email not sent to",
      params.to,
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
        from: "WiseStack AI <onboarding@resend.dev>",
        to: [params.to],
        subject: SUBJECT,
        html,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      console.error("[Invitation email] Resend API error", res.status, errBody);
      return;
    }
  } catch (err) {
    console.error("[Invitation email] Failed to send", err);
  }
}

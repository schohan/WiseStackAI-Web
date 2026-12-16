import { sendEmail, type EmailOutcome } from "./send-email";
import { formatEmailDate, renderEmail, type EmailContent, type Inline } from "./layout";

export interface SendInvitationEmailParams {
  to: string;
  organizationName: string;
  /**
   * `owner`: the platform set up this organization and the invitee will run it (a tenant invite).
   * `member`: someone in the organization invited a colleague.
   */
  kind: "owner" | "member";
  role: string;
  inviteUrl: string;
  /** Who sent a member invite. Leave out for owner invites and when unknown. */
  inviterName?: string;
  /** Team a team-scoped member invite joins. */
  teamName?: string;
  expiresAt?: Date;
}

/** How a member invite describes the access it grants. Never the internal role slug. */
const ACCESS: Record<string, string> = {
  org_admin: "an administrator",
  org_member: "a member",
  viewer: "a viewer",
  team_admin: "a team administrator",
  team_member: "a team member",
};

/** Builds the invite email without sending it. */
export function buildInvitationEmail(params: SendInvitationEmailParams): EmailContent & { subject: string } {
  const org = params.organizationName;
  const notes = params.expiresAt
    ? [`This invitation expires on ${formatEmailDate(params.expiresAt)}. After that, you will need a new invitation.`]
    : [];
  const footer = `This invitation was sent to ${params.to}. If you weren't expecting it, you can safely ignore this email.`;
  const action = { label: "Accept invitation", url: params.inviteUrl };

  if (params.kind === "owner") {
    return {
      subject: `Your ${org} workspace on WiseStack AI is ready`,
      preheader: `Accept your invitation to start managing ${org} on WiseStack AI.`,
      heading: "Your workspace is ready",
      paragraphs: [
        ["A WiseStack AI workspace has been set up for ", { bold: org }, ", and you have been named its administrator."],
        "Accept the invitation to sign in, or create your account if you don't have one yet. You can then configure your workspace and invite your team.",
      ],
      action,
      notes,
      footer,
    };
  }

  const access = ACCESS[params.role];
  const where: Inline[] = params.teamName
    ? ["the ", { bold: params.teamName }, " team in ", { bold: org }]
    : [{ bold: org }];
  const lead: Inline[] = params.inviterName
    ? [`${params.inviterName} has invited you to join `, ...where, " on WiseStack AI"]
    : ["You have been invited to join ", ...where, " on WiseStack AI"];
  return {
    subject: params.inviterName
      ? `${params.inviterName} invited you to join ${org} on WiseStack AI`
      : `You're invited to join ${org} on WiseStack AI`,
    preheader: `Accept your invitation to join ${org} on WiseStack AI.`,
    heading: `Join ${org} on WiseStack AI`,
    paragraphs: [
      [...lead, access ? ` as ${access}.` : "."],
      "Accept the invitation to sign in, or create your account if you don't have one yet.",
    ],
    action,
    notes,
    footer,
  };
}

/** Sends the invite email. Never throws; the outcome says whether it went out, so the invite can show it. */
export async function sendInvitationEmail(params: SendInvitationEmailParams): Promise<EmailOutcome> {
  const { subject, ...content } = buildInvitationEmail(params);
  return sendEmail({ to: params.to, subject, ...renderEmail(content), label: "invite", consoleDetails: { inviteUrl: params.inviteUrl } });
}

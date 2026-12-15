/**
 * Type definitions for onboarding email templates.
 * Templates use {{placeholder}} syntax; replace with values when sending.
 */

/** Data for the organization invite email (sent to invitees). */
export interface InviteToJoinTemplateData {
  /** Invitee's email address. */
  inviteeEmail: string;
  /** Organization name that is inviting. */
  organizationName: string;
  /** Role the invitee will have (e.g. org_member, team_admin). */
  role: string;
  /** Full URL to accept the invite (e.g. https://app.example.com/invites/TOKEN). */
  inviteUrl: string;
  /** Optional name of the person who sent the invite. */
  inviterName?: string;
  /**
   * Optional full line for inviter, e.g. "Jane Smith sent you this invitation."
   * Replace with "" to omit; the template has a paragraph that displays this.
   */
  inviterLine?: string;
  /** When the invite expires (for display, e.g. "March 11, 2026"). */
  expiresAtFormatted?: string;
  /**
   * Optional full line for expiry, e.g. "This invite is valid until March 11, 2026."
   * Replace with "" to omit.
   */
  expiresLine?: string;
}

/** Single membership entry for the welcome email. */
export interface WelcomeMembershipItem {
  /** Organization name. */
  organizationName: string;
  /** Role in that org (e.g. org_member, viewer). */
  role: string;
  /** Team name if membership is team-scoped; otherwise undefined. */
  teamName?: string;
}

/** Data for the welcome email (sent after user successfully joins WiseStack AI). */
export interface WelcomeJoinedTemplateData {
  /** User's display name. */
  userName: string;
  /** User's email (for greeting or account reference). */
  userEmail: string;
  /** List of organizations and teams the user is now a member of. */
  memberships: WelcomeMembershipItem[];
  /**
   * Pre-rendered HTML table rows for the memberships table.
   * One row per membership, e.g. <tr><td>Acme Inc</td><td>—</td><td>org_member</td></tr>.
   * Use renderWelcomeMembershipsRows() to generate from memberships.
   */
  membershipsRows: string;
  /** URL to the app dashboard (e.g. https://app.example.com/app). */
  appUrl: string;
}

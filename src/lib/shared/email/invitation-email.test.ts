import { describe, expect, it } from "vitest";
import { buildInvitationEmail } from "./invitation-email";
import { renderEmail } from "./layout";

const base = { to: "new@acme.test", organizationName: "Acme", inviteUrl: "https://app.test/invites/t1", expiresAt: new Date("2026-12-23T12:00:00Z") };

describe("invitation email", () => {
  it("names the team and the access for a team invite", () => {
    const { subject, ...content } = buildInvitationEmail({ ...base, kind: "member", role: "team_admin", inviterName: "Ada", teamName: "Platform" });
    const { text } = renderEmail(content);
    expect(subject).toBe("Ada invited you to join Acme on WiseStack AI");
    expect(text).toContain("Ada has invited you to join the Platform team in Acme on WiseStack AI as a team administrator.");
    expect(text).toContain("This invitation expires on December 23, 2026.");
    expect(text).toContain("Accept invitation: https://app.test/invites/t1");
  });

  it("escapes names in the HTML", () => {
    const { subject: _s, ...content } = buildInvitationEmail({ ...base, organizationName: "<b>Acme</b>", kind: "member", role: "org_member", inviterName: "Eve <script>" });
    const { html } = renderEmail(content);
    expect(html).not.toContain("<script>");
    expect(html).toContain("Eve &lt;script&gt;");
    expect(html).toContain("&lt;b&gt;Acme&lt;/b&gt;");
  });
});

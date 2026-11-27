/**
 * Embedded copy of invite-to-join.html for use at runtime (works in bundled server).
 * Edit invite-to-join.html as the source of truth; sync this string when the template changes.
 */
export const INVITE_TO_JOIN_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>You're invited to join WiseStack AI</title>
</head>
<body style="margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; font-size: 16px; line-height: 1.5; color: #1e293b; background-color: #f8fafc;">
  <div style="max-width: 560px; margin: 0 auto; padding: 32px 24px;">
    <div style="text-align: center; margin-bottom: 32px;">
      <h1 style="margin: 0; font-size: 24px; font-weight: 700; color: #0f172a;">WiseStack AI</h1>
    </div>
    <div style="background: #ffffff; border-radius: 12px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.08);">
      <h2 style="margin: 0 0 16px; font-size: 20px; font-weight: 600; color: #0f172a;">You're invited to join</h2>
      <p style="margin: 0 0 24px; color: #475569;">
        <strong>{{organizationName}}</strong> has invited you to join WiseStack AI as <strong>{{role}}</strong>.
      </p>
      <p style="margin: 0 0 24px; color: #475569;">{{inviterLine}}</p>
      <p style="margin: 0 0 24px; color: #475569;">
        Click the button below to accept and get started. If you don't have an account yet, you'll be able to create one.
      </p>
      <p style="margin: 0 0 24px; font-size: 14px; color: #64748b;">{{expiresLine}}</p>
      <div style="text-align: center; margin: 28px 0;">
        <a href="{{inviteUrl}}" style="display: inline-block; padding: 12px 24px; background: #0f172a; color: #ffffff !important; text-decoration: none; font-weight: 600; border-radius: 8px;">Accept invitation</a>
      </div>
      <p style="margin: 24px 0 0; font-size: 14px; color: #64748b;">
        If the button doesn't work, copy and paste this link into your browser:<br />
        <a href="{{inviteUrl}}" style="color: #3b82f6; word-break: break-all;">{{inviteUrl}}</a>
      </p>
    </div>
    <p style="margin: 24px 0 0; text-align: center; font-size: 13px; color: #94a3b8;">
      This invitation was sent to {{inviteeEmail}}. If you didn't expect this email, you can ignore it.
    </p>
  </div>
</body>
</html>
`;

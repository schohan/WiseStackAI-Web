/**
 * Email verification service interface. Used by Better Auth's email verification
 * plugin (when enabled) to send verification emails. Implement with a real provider
 * (e.g. Resend, SendGrid) or use MockEmailVerificationService for dev/tests.
 */

export interface SendVerificationEmailParams {
  user: { id: string; email: string; name: string };
  url: string;
  token: string;
}

export interface IEmailVerificationService {
  /**
   * Send a verification email to the user. Better Auth calls this when
   * email verification is enabled (e.g. sendOnSignUp or sendOnSignIn).
   * Avoid awaiting in serverless; use waitUntil or fire-and-forget where appropriate.
   */
  sendVerificationEmail(
    params: SendVerificationEmailParams,
    request?: Request,
  ): Promise<void>;
}

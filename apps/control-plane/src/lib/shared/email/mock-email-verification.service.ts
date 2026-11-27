import type {
  IEmailVerificationService,
  SendVerificationEmailParams,
} from "./email-verification.interface.js";

/**
 * No-op implementation of email verification. Use in development or when
 * email verification is not yet wired to a real provider. Replace with a
 * real implementation (e.g. Resend, SendGrid) and inject where getAuth()
 * is configured with emailVerification.sendVerificationEmail.
 */
export class MockEmailVerificationService implements IEmailVerificationService {
  async sendVerificationEmail(
    _params: SendVerificationEmailParams,
    _request?: Request,
  ): Promise<void> {
    // No-op. In dev you could log: console.debug("[MockEmailVerification] would send", _params.url);
  }
}

export const mockEmailVerificationService = new MockEmailVerificationService();

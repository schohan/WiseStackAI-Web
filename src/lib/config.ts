/**
 * Central app configuration. All app-specific environment variables are read here.
 * Application code (auth, db-config, etc.) must use this module instead of reading
 * process.env or import.meta.env directly.
 *
 * Supports both process.env (Node, Astro SSR, CLI scripts) and import.meta.env (Vite/Astro client).
 */

import { isProductionEnv, llmOverrideAllowed } from "./shared/node-env";

function getEnv(key: string): string | undefined {
  if (typeof process !== "undefined" && process.env?.[key] !== undefined) {
    return process.env[key];
  }
  if (typeof import.meta !== "undefined" && (import.meta as { env?: Record<string, string> }).env?.[key] !== undefined) {
    return (import.meta as { env: Record<string, string> }).env[key];
  }
  return undefined;
}

// ─── Mode ─────────────────────────────────────────────────────────────────

/** MODE wins over NODE_ENV. Short forms count too: dev/prod/stage/test (see shared/node-env). */
export const isProduction = isProductionEnv(getEnv("MODE") ?? getEnv("NODE_ENV"));

// ─── Auth (server) ─────────────────────────────────────────────────────────

export const auth = {
  baseURL: getEnv("BETTER_AUTH_URL") ?? "http://localhost:4321",
  secret: getEnv("BETTER_AUTH_SECRET") ?? "change-this-in-production",
  get trustedOrigins(): string[] {
    const base = getEnv("BETTER_AUTH_URL");
    const extra = getEnv("BETTER_AUTH_TRUSTED_ORIGINS");
    const origins = base ? [base] : [];
    if (extra) {
      origins.push(...extra.split(",").map((s) => s.trim()).filter(Boolean));
    }
    return origins;
  },
  socialProviders: (() => {
    const providers: Record<string, { clientId: string; clientSecret: string }> = {};
    const googleId = getEnv("GOOGLE_CLIENT_ID");
    const googleSecret = getEnv("GOOGLE_CLIENT_SECRET");
    if (googleId && googleSecret) providers.google = { clientId: googleId, clientSecret: googleSecret };
    const githubId = getEnv("GITHUB_CLIENT_ID");
    const githubSecret = getEnv("GITHUB_CLIENT_SECRET");
    if (githubId && githubSecret) providers.github = { clientId: githubId, clientSecret: githubSecret };
    const twitterId = getEnv("X_CLIENT_ID");
    const twitterSecret = getEnv("X_CLIENT_SECRET");
    if (twitterId && twitterSecret) providers.twitter = { clientId: twitterId, clientSecret: twitterSecret };
    return providers;
  })(),
} as const;

// ─── Auth (client; use PUBLIC_* in env for browser) ────────────────────────

export const authPublicBaseURL =
  getEnv("PUBLIC_BETTER_AUTH_URL") ?? getEnv("BETTER_AUTH_URL") ?? "http://localhost:4321";

// ─── Database (raw env values for db-config to build connection) ───────────

export const databaseEnv = {
  DATABASE_URL: getEnv("DATABASE_URL"),
  DATABASE_HOST: getEnv("DATABASE_HOST") ?? "localhost",
  DATABASE_PORT: getEnv("DATABASE_PORT") ?? "27017",
  DATABASE_NAME: getEnv("DATABASE_NAME") ?? "wisestackai",
  DATABASE_USER: getEnv("DATABASE_USER") ?? "",
  DATABASE_PASSWORD: getEnv("DATABASE_PASSWORD") ?? "",
  DATABASE_AUTH_SOURCE: getEnv("DATABASE_AUTH_SOURCE"),
} as const;

// ─── Simulated payments (mock credit packs and plan changes) ──────────────

export const mockPayments = {
  /**
   * BILLING_MOCK_PAYMENTS: allow simulated credit purchases, plan changes and auto top-off,
   * which add credits or change the plan with no payment. Default on outside production and
   * off in production; set `true` only on a demo deployment.
   */
  get enabled(): boolean {
    const raw = getEnv("BILLING_MOCK_PAYMENTS")?.trim().toLowerCase();
    if (raw === "true" || raw === "1") return true;
    if (raw === "false" || raw === "0") return false;
    return !isProductionEnv(getEnv("MODE") ?? getEnv("NODE_ENV"));
  },
} as const;

// ─── Stripe (billing, subscriptions, webhooks) ────────────────────────────

export const stripe = {
  /** Secret key for Stripe API (server-only). Required for checkout/portal/webhooks. */
  get secretKey(): string | undefined {
    return getEnv("STRIPE_SECRET_KEY");
  },
  /** Webhook signing secret (e.g. whsec_...). Required to verify webhook signatures. */
  get webhookSecret(): string | undefined {
    return getEnv("STRIPE_WEBHOOK_SECRET");
  },
  /** Optional: price IDs for subscription plans (monthly). Used by checkout session. */
  get priceIdStarter(): string | undefined {
    return getEnv("STRIPE_PRICE_STARTER_MONTHLY") ?? getEnv("STRIPE_PRICE_TEAM_MONTHLY");
  },
  get priceIdGrowth(): string | undefined {
    return getEnv("STRIPE_PRICE_GROWTH_MONTHLY") ?? getEnv("STRIPE_PRICE_PLATFORM_MONTHLY");
  },
  get priceIdBusiness(): string | undefined {
    return getEnv("STRIPE_PRICE_BUSINESS_MONTHLY");
  },
  /** @deprecated Use priceIdStarter */
  get priceIdTeam(): string | undefined {
    return this.priceIdStarter;
  },
  /** @deprecated Use priceIdGrowth */
  get priceIdPlatform(): string | undefined {
    return this.priceIdGrowth;
  },
  /** One-time credit pack price IDs (20k / 120k / 300k credits). Legacy env names supported. */
  get priceIdCredits20k(): string | undefined {
    return getEnv("STRIPE_PRICE_CREDITS_20K") ?? getEnv("STRIPE_PRICE_CREDITS_100");
  },
  get priceIdCredits120k(): string | undefined {
    return getEnv("STRIPE_PRICE_CREDITS_120K") ?? getEnv("STRIPE_PRICE_CREDITS_500");
  },
  get priceIdCredits300k(): string | undefined {
    return getEnv("STRIPE_PRICE_CREDITS_300K") ?? getEnv("STRIPE_PRICE_CREDITS_2000");
  },
  /** @deprecated Use priceIdCredits20k */
  get priceIdCredits100(): string | undefined {
    return this.priceIdCredits20k;
  },
  /** @deprecated Use priceIdCredits120k */
  get priceIdCredits500(): string | undefined {
    return this.priceIdCredits120k;
  },
  /** @deprecated Use priceIdCredits300k */
  get priceIdCredits2000(): string | undefined {
    return this.priceIdCredits300k;
  },
  /** Optional: price ID for drift tracking add-on (monthly). Task 4.6 — UC-P.4. */
  get priceIdDriftAddOnMonthly(): string | undefined {
    return getEnv("STRIPE_PRICE_DRIFT_ADDON_MONTHLY");
  },
  /** Whether Stripe is configured (has secret key). */
  get isConfigured(): boolean {
    return Boolean(stripe.secretKey);
  },
} as const;

// ─── Invitation / onboarding emails ───────────────────────────────────────

export const email = {
  /**
   * When true, invitation emails are sent via the configured provider (Resend if RESEND_API_KEY is set).
   * When false, invitation email content is only printed to the server console (no send).
   */
  get useRealEmailService(): boolean {
    const v = getEnv("USE_REAL_EMAIL_SERVICE");
    return v === "true" || v === "1";
  },
  /** Optional. Required to send via Resend itself; optional when EMAIL_API_URL points at a Resend-compatible server. */
  get resendApiKey(): string | undefined {
    return getEnv("RESEND_API_KEY");
  },
  /**
   * Base URL of a Resend-compatible API (we POST to `<url>/emails`). Defaults to Resend.
   * Point it at a self-hosted server (e.g. maildotnull) for local development and testing.
   */
  get apiUrl(): string {
    return (getEnv("EMAIL_API_URL")?.trim() || "https://api.resend.com").replace(/\/+$/, "");
  },
  /** True when EMAIL_API_URL overrides the real Resend endpoint. */
  get usesCustomApiUrl(): boolean {
    return this.apiUrl !== "https://api.resend.com";
  },
  /** Sender shown on every email. Use a domain verified with Resend in production. */
  get from(): string {
    return getEnv("EMAIL_FROM") ?? "WiseStack AI <onboarding@resend.dev>";
  },
} as const;

// ─── Job status updates ────────────────────────────────────────────────────

export const jobStatus = {
  /**
   * Running jobs are pushed to open pages (server-sent events) as the worker records them.
   * This is the slow fallback: how often a page re-checks a running job. Default 30000,
   * minimum 5000.
   */
  get pollIntervalMs(): number {
    const raw = Number(getEnv("JOB_STATUS_POLL_MS") ?? "30000");
    return Number.isFinite(raw) ? Math.max(5_000, Math.round(raw)) : 30_000;
  },
} as const;

// ─── Process role and job worker ───────────────────────────────────────────

export type ProcessRole = "web" | "worker" | "all";

export const processRole = {
  /**
   * ROLE picks what the process runs: `web` (pages and API), `worker` (background jobs) or
   * `all` (both, for local development and single-box setups). Default `web`.
   */
  get role(): ProcessRole {
    const raw = (getEnv("ROLE") ?? "web").trim().toLowerCase();
    if (raw === "web" || raw === "worker" || raw === "all") return raw;
    throw new Error(`ROLE must be web, worker or all (got "${raw}")`);
  },
} as const;

export const jobWorker = {
  /** Jobs one worker process runs at once. Default 4. */
  get concurrency(): number {
    const raw = Number(getEnv("WORKER_CONCURRENCY") ?? "4");
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 4;
  },
} as const;

// ─── Model calls (inference) ───────────────────────────────────────────────

export type InferenceMode = "live" | "mock";

export const inference = {
  /**
   * INFERENCE_MODE: `live` calls providers; `mock` returns sample output and calls nothing.
   * Default `live` in production or when LLM_OVERRIDE_URL is set, `mock` everywhere else.
   * A run that names a mock scenario is always mock.
   */
  get mode(): InferenceMode {
    const raw = getEnv("INFERENCE_MODE")?.trim().toLowerCase();
    if (!raw) return isProduction || getEnv("LLM_OVERRIDE_URL")?.trim() ? "live" : "mock";
    if (raw === "live" || raw === "mock") return raw;
    throw new Error(`INFERENCE_MODE must be live or mock (got "${raw}")`);
  },
  /**
   * LLM_OVERRIDE_URL sends every model call to one OpenAI-compatible server (Ollama, vLLM,
   * LM Studio) instead of each model's provider. For pnpm dev and the dev and test stacks only.
   */
  get overrideUrl(): string | undefined {
    const url = getEnv("LLM_OVERRIDE_URL")?.trim();
    if (!url) return undefined;
    if (!llmOverrideAllowed(getEnv("MODE") ?? getEnv("NODE_ENV"), getEnv("ENVIRONMENT"))) {
      throw new Error("LLM_OVERRIDE_URL is for development and the dev and test environments; unset it");
    }
    return url;
  },
  /** Timeout for calls to LLM_OVERRIDE_URL. Local models are slow; default 600000. */
  get overrideTimeoutMs(): number {
    const raw = Number(getEnv("LLM_OVERRIDE_TIMEOUT_MS") ?? "600000");
    return Number.isFinite(raw) && raw >= 1000 ? Math.round(raw) : 600_000;
  },
} as const;

// ─── File storage (dataset source documents) ───────────────────────────────

export const fileStorage = {
  /** `local` (bare `pnpm dev` only: one process, one disk) or `s3` (any S3-compatible store). */
  get provider(): string {
    return getEnv("FILE_STORAGE_PROVIDER") ?? "local";
  },
  get localPath(): string {
    return getEnv("FILE_STORAGE_LOCAL_PATH") ?? "./data/uploads";
  },
  get maxFileSizeBytes(): number {
    const mb = Number(getEnv("FILE_STORAGE_MAX_FILE_MB") ?? "25");
    return mb * 1024 * 1024;
  },
  get maxJobSizeBytes(): number {
    const mb = Number(getEnv("FILE_STORAGE_MAX_JOB_MB") ?? "100");
    return mb * 1024 * 1024;
  },
  get s3Bucket(): string | undefined {
    return getEnv("FILE_STORAGE_S3_BUCKET");
  },
  /** Optional key prefix inside the bucket. */
  get s3Prefix(): string | undefined {
    return getEnv("FILE_STORAGE_S3_PREFIX");
  },
  /** Falls back to the AWS SDK's own region resolution (AWS_REGION) when unset. */
  get s3Region(): string | undefined {
    return getEnv("FILE_STORAGE_S3_REGION");
  },
  /**
   * S3-compatible endpoint for a store other than AWS: the stack's SeaweedFS (http://storage:8333),
   * Tigris (https://t3.storage.dev), Cloudflare R2
   * (https://<account>.r2.cloudflarestorage.com) or GCS (https://storage.googleapis.com).
   * Unset means AWS S3.
   */
  get s3Endpoint(): string | undefined {
    return getEnv("FILE_STORAGE_S3_ENDPOINT");
  },
  /** Path-style URLs (endpoint/bucket/key). Self-hosted stores need it. Default: on when an endpoint is set. */
  get s3ForcePathStyle(): boolean {
    const raw = getEnv("FILE_STORAGE_S3_FORCE_PATH_STYLE")?.trim().toLowerCase();
    if (raw === "true" || raw === "1") return true;
    if (raw === "false" || raw === "0") return false;
    return Boolean(this.s3Endpoint);
  },
} as const;

// ─── OpenRouter (registry refresh ingestion) ───────────────────────────────

export const synthesisRuntime = {
  /** Provider model id sent with live synthesis jobs, for example openai/gpt-4o-mini. */
  get inferenceId(): string | undefined {
    return getEnv("SYNTHESIS_INFERENCE_ID");
  },
} as const;

export const openRouter = {
  get apiKey(): string | undefined {
    return getEnv("OPENROUTER_API_KEY");
  },
  /** Chat completions endpoint for models routed through OpenRouter. */
  get chatUrl(): string {
    return getEnv("OPENROUTER_CHAT_URL") ?? "https://openrouter.ai/api/v1/chat/completions";
  },
  /** Per-request timeout for provider chat calls. Default 60000. */
  get timeoutMs(): number {
    const raw = Number(getEnv("OPENROUTER_TIMEOUT_MS") ?? "60000");
    return Number.isFinite(raw) && raw >= 1000 ? Math.round(raw) : 60_000;
  },
  get modelsUrl(): string {
    return getEnv("OPENROUTER_MODELS_URL") ?? "https://openrouter.ai/api/v1/models";
  },
} as const;

// ─── Artificial Analysis (benchmarks / latency ingestion) ────────────────────

export const artificialAnalysis = {
  get apiKey(): string | undefined {
    return getEnv("ARTIFICIAL_ANALYSIS_API_KEY");
  },
  get modelsUrl(): string {
    return (
      getEnv("ARTIFICIAL_ANALYSIS_MODELS_URL") ??
      "https://artificialanalysis.ai/api/v2/data/llms/models"
    );
  },
} as const;

// ─── Feature flags ─────────────────────────────────────────────────────────

export const features = {
  get goldenSynthesis(): boolean {
    const v = getEnv("FEATURE_GOLDEN_SYNTHESIS");
    return v === "true" || v === "1" || !isProduction;
  },
} as const;

// ─── Provider connection secrets (AES-256-GCM master key, base64) ─────────

export const providerCredentials = {
  /** 32-byte key, base64-encoded. Required to store or decrypt provider API secrets. */
  get encryptionKey(): string | undefined {
    return getEnv("PROVIDER_CREDENTIALS_KEY");
  },
} as const;

// ─── Superadmin (seeds / bootstrap) ───────────────────────────────────────

export const superadmin = {
  get email(): string {
    const v = getEnv("SUPERADMIN_EMAIL");
    if (!v) throw new Error("[config] Missing required env: SUPERADMIN_EMAIL");
    return v;
  },
  get password(): string {
    const v = getEnv("SUPERADMIN_PASSWORD");
    if (!v) throw new Error("[config] Missing required env: SUPERADMIN_PASSWORD");
    return v;
  },
  get name(): string {
    return getEnv("SUPERADMIN_NAME") ?? "Superadmin";
  },
} as const;

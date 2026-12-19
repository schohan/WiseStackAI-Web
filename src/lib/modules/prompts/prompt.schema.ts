import type { ObjectId } from "mongodb";
import { QUICK_PROMPT_MAX_CHARS } from "../quick-prompt/quick-prompt.schema";

export const PROMPT_TEMPLATES_COLLECTION = "promptTemplates";

export const PROMPT_NAME_MAX = 80;
export const PROMPT_DESCRIPTION_MAX = 280;
export const PROMPT_BODY_MAX = QUICK_PROMPT_MAX_CHARS;
export const PROMPT_LIST_MAX = 50;
export const PROMPT_DUPLICATE_MAX_ATTEMPT = 20;

export const PROMPT_NAME_COLLATION = { locale: "en", strength: 2 } as const;

/** One immutable body. Runs and approvals point at a version, so their text never changes under them. */
export interface PromptVersion {
  version: number;
  body: string;
  createdBy: ObjectId;
  createdAt: Date;
}

export interface PromptTemplateDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  name: string;
  /** Current body; always equals the body of the latest entry in `versions`. */
  body: string;
  /** Current version number, starting at 1. */
  version: number;
  versions: PromptVersion[];
  description: string | null;
  /** Project the prompt belongs to. Prompts are shared with everyone who can open the project. */
  projectId: ObjectId;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface PromptActor {
  userId: ObjectId;
  canManageOrg: boolean;
  headers?: Headers;
}

export interface CreatePromptTemplateInput {
  projectId: string;
  name: string;
  body: string;
  description?: string | null;
}

export interface UpdatePromptTemplateInput {
  name: string;
  /** Omitted when only the name or note changed. */
  body?: string;
  description?: string | null;
  /** Version the editor opened. New text is refused when someone saved another version since. */
  baseVersion?: number;
}

export interface ListPromptTemplatesQuery {
  projectId: string | null;
  mine?: boolean;
  q?: string;
  limit?: number;
  offset?: number;
}

export class PromptValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PromptValidationError";
  }
}

export class PromptNameConflictError extends Error {
  constructor(name: string) {
    super(`A prompt named "${name}" already exists in this project.`);
    this.name = "PromptNameConflictError";
  }
}

export class PromptNotFoundError extends Error {
  constructor() {
    super("This prompt is no longer available.");
    this.name = "PromptNotFoundError";
  }
}

export class PromptVersionNotFoundError extends Error {
  constructor(version: number) {
    super(`Version ${version} of this prompt does not exist.`);
    this.name = "PromptVersionNotFoundError";
  }
}

/** Someone saved a newer version after this edit started. */
export class PromptVersionConflictError extends Error {
  constructor(public readonly currentVersion: number) {
    super(`Someone saved v${currentVersion} while you were editing.`);
    this.name = "PromptVersionConflictError";
  }
}

/** The prompt is still the project's default or a benchmark's chosen prompt. */
export class PromptPinnedError extends Error {
  constructor(use: { defaults: number; benchmarks: number }) {
    const parts = [
      use.defaults > 0 ? "it is the project's default prompt" : null,
      use.benchmarks === 1 ? "a benchmark uses it" : use.benchmarks > 1 ? `${use.benchmarks} benchmarks use it` : null,
    ].filter(Boolean);
    super(`This prompt can't be deleted: ${parts.join(" and ")}. Pick another prompt there first.`);
    this.name = "PromptPinnedError";
  }
}

export class PromptForbiddenError extends Error {
  constructor() {
    super("You can view prompts, not create them.");
    this.name = "PromptForbiddenError";
  }
}

export function duplicatePromptName(original: string, attempt: number): string {
  const suffix = attempt <= 1 ? " copy" : ` copy ${attempt}`;
  const room = PROMPT_NAME_MAX - suffix.length;
  const base = original.trim().slice(0, Math.max(0, room)).trimEnd();
  return `${base}${suffix}`.slice(0, PROMPT_NAME_MAX);
}

export function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  );
}

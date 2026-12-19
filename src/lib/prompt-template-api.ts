export interface PromptTemplateRecord {
  id: string;
  name: string;
  body: string;
  description: string | null;
  projectId: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  /** Current version number. */
  version: number;
  /** Version history, newest first. */
  versions: Array<{ version: number; createdAt: string; createdByName?: string }>;
}

/** One version's text. */
export interface PromptVersionRecord {
  templateId: string;
  name: string;
  version: number;
  body: string;
  currentVersion: number;
}

/** What still uses a prompt, and so keeps it from being deleted. */
export interface PromptUsageRecord {
  defaults: Array<{ id: string; name: string; version: number }>;
  benchmarks: Array<{ id: string; name: string; version: number }>;
}

export interface PromptTemplateList {
  items: PromptTemplateRecord[];
  total: number;
}

export interface PromptTemplateInput {
  name: string;
  body: string;
  description?: string | null;
}

export interface PromptAccess {
  canRead: boolean;
  canCreate: boolean;
}

export async function fetchPromptAccess(orgId: string): Promise<PromptAccess> {
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates/access`);
  if (!res.ok) return { canRead: false, canCreate: false };
  const data = (await res.json()) as { canRead?: boolean; canCreate?: boolean };
  return {
    canRead: Boolean(data.canRead),
    canCreate: Boolean(data.canCreate),
  };
}

export class PromptApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "PromptApiError";
    this.status = status;
    this.code = code;
  }
}

async function readError(res: Response): Promise<PromptApiError> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  return new PromptApiError(data.error ?? "Request failed", res.status, data.code);
}

export async function listPromptTemplates(
  orgId: string,
  query: {
    projectId: string;
    mine?: boolean;
    q?: string;
    limit?: number;
    offset?: number;
  },
): Promise<PromptTemplateList> {
  const params = new URLSearchParams();
  params.set("projectId", query.projectId);
  if (query.mine) params.set("mine", "1");
  if (query.q) params.set("q", query.q);
  if (query.limit != null) params.set("limit", String(query.limit));
  if (query.offset != null) params.set("offset", String(query.offset));
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates?${params.toString()}`);
  if (!res.ok) throw await readError(res);
  return (await res.json()) as PromptTemplateList;
}

export async function getPromptTemplate(orgId: string, promptId: string): Promise<PromptTemplateRecord> {
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates/${promptId}`);
  if (!res.ok) throw await readError(res);
  const data = (await res.json()) as { prompt: PromptTemplateRecord };
  return data.prompt;
}

export async function getPromptVersion(
  orgId: string,
  promptId: string,
  version: number,
): Promise<PromptVersionRecord> {
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates/${promptId}/versions/${version}`);
  if (!res.ok) throw await readError(res);
  const data = (await res.json()) as { prompt: PromptVersionRecord };
  return data.prompt;
}

export async function fetchPromptUsage(orgId: string, promptId: string): Promise<PromptUsageRecord> {
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates/${promptId}/usage`);
  if (!res.ok) throw await readError(res);
  const data = (await res.json()) as { usage: PromptUsageRecord };
  return data.usage;
}

export async function createPromptTemplate(
  orgId: string,
  projectId: string,
  input: PromptTemplateInput,
): Promise<PromptTemplateRecord> {
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...input, projectId }),
  });
  if (!res.ok) throw await readError(res);
  const data = (await res.json()) as { prompt: PromptTemplateRecord };
  return data.prompt;
}

export async function updatePromptTemplate(
  orgId: string,
  promptId: string,
  /** Leave `body` out when the text is unchanged; `baseVersion` is the version the edit started from. */
  input: Omit<PromptTemplateInput, "body"> & { body?: string; baseVersion?: number },
): Promise<PromptTemplateRecord> {
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates/${promptId}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw await readError(res);
  const data = (await res.json()) as { prompt: PromptTemplateRecord };
  return data.prompt;
}

export async function deletePromptTemplate(orgId: string, promptId: string): Promise<void> {
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates/${promptId}`, { method: "DELETE" });
  if (!res.ok) throw await readError(res);
}

export async function duplicatePromptTemplate(orgId: string, promptId: string): Promise<PromptTemplateRecord> {
  const res = await fetch(`/api/orgs/${orgId}/prompt-templates/${promptId}/duplicate`, { method: "POST" });
  if (!res.ok) throw await readError(res);
  const data = (await res.json()) as { prompt: PromptTemplateRecord };
  return data.prompt;
}

export function promptPreview(item: { description: string | null; body: string }): string {
  const description = item.description?.trim();
  if (description) return description;
  return item.body.replace(/\s+/g, " ").trim().slice(0, 80);
}

export function promptTimeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}

import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ZONE_PATH = fileURLToPath(new URL("./agent-access.zone.json", import.meta.url));
export const OUTPUT_PATH = fileURLToPath(new URL("./out/agent-access.zone", import.meta.url));

export class MissingEnvError extends Error {
  constructor(name: string) {
    super(`Missing ${name}`);
    this.name = "MissingEnvError";
  }
}

export interface ZoneRecord {
  name: string;
  type: "SVCB" | "TXT";
  priority?: number;
  target?: string;
  params?: Record<string, string>;
  value?: string;
}

interface ZoneFile {
  records: ZoneRecord[];
}

function substitute(value: string, env: { AGENT_HOST: string; PUBLIC_ORIGIN: string }): string {
  return value
    .replaceAll("${AGENT_HOST}", env.AGENT_HOST)
    .replaceAll("${PUBLIC_ORIGIN}", env.PUBLIC_ORIGIN);
}

export function requireEnv(env: NodeJS.ProcessEnv = process.env): {
  AGENT_HOST: string;
  PUBLIC_ORIGIN: string;
} {
  const AGENT_HOST = env.AGENT_HOST?.trim();
  const PUBLIC_ORIGIN = env.PUBLIC_ORIGIN?.trim().replace(/\/$/, "");
  if (!AGENT_HOST) throw new MissingEnvError("AGENT_HOST");
  if (!PUBLIC_ORIGIN) throw new MissingEnvError("PUBLIC_ORIGIN");
  return { AGENT_HOST, PUBLIC_ORIGIN };
}

export async function loadZone(
  env: { AGENT_HOST: string; PUBLIC_ORIGIN: string },
  capSha256?: string,
): Promise<ZoneRecord[]> {
  const raw = JSON.parse(await readFile(ZONE_PATH, "utf8")) as ZoneFile;
  return raw.records.map((record) => {
    const next: ZoneRecord = {
      ...record,
      name: substitute(record.name, env),
      value: record.value ? substitute(record.value, env) : undefined,
      params: record.params
        ? Object.fromEntries(
            Object.entries(record.params).map(([key, value]) => [key, substitute(value, env)]),
          )
        : undefined,
    };
    if (next.type === "SVCB" && next.params && capSha256 && next.params.alpn === "mcp") {
      next.params = { ...next.params, "cap-sha256": capSha256 };
    }
    return next;
  });
}

export function renderBind(records: ZoneRecord[]): string {
  return records
    .map((record) => {
      if (record.type === "TXT") {
        return `${record.name}. 3600 IN TXT ${JSON.stringify(record.value ?? "")}`;
      }
      const params = Object.entries(record.params ?? {})
        .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
        .join(" ");
      return `${record.name}. 3600 IN SVCB ${record.priority ?? 1} ${record.target ?? "."} ${params}`.trim();
    })
    .join("\n")
    .concat("\n");
}

export async function hashFile(path: string): Promise<string> {
  const bytes = await readFile(path);
  return createHash("sha256").update(bytes).digest("hex");
}

export async function renderZone(options: {
  env?: NodeJS.ProcessEnv;
  capFile?: string;
  capBytes?: Uint8Array;
  fetchImpl?: typeof fetch;
  write?: boolean;
}): Promise<string> {
  const env = requireEnv(options.env ?? process.env);
  let capSha: string | undefined;
  if (options.capFile) {
    capSha = await hashFile(options.capFile);
  } else if (options.capBytes) {
    capSha = createHash("sha256").update(options.capBytes).digest("hex");
  } else if (options.fetchImpl) {
    const response = await options.fetchImpl(
      `${env.PUBLIC_ORIGIN}/.well-known/wisestack-capabilities.json`,
    );
    if (!response.ok) {
      throw new Error(`Capability document returned ${response.status}`);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    capSha = createHash("sha256").update(bytes).digest("hex");
  }
  const records = await loadZone(env, capSha);
  const text = renderBind(records);
  if (options.write !== false) {
    await mkdir(dirname(OUTPUT_PATH), { recursive: true });
    await writeFile(OUTPUT_PATH, text);
  }
  return text;
}

export interface CloudflareChange {
  type: string;
  name: string;
  content: string;
  ttl: number;
}

export function cloudflareChanges(bind: string): CloudflareChange[] {
  return bind
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, , , type, ...rest] = line.split(" ");
      return {
        type,
        name: name.replace(/\.$/, ""),
        content: rest.join(" "),
        ttl: 3600,
      };
    });
}

export async function publishZone(options: {
  apply: boolean;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  zoneText: string;
}): Promise<{ applied: boolean; changes: CloudflareChange[] }> {
  const changes = cloudflareChanges(options.zoneText);
  if (!options.apply) {
    return { applied: false, changes };
  }
  const env = options.env ?? process.env;
  const provider = env.DNS_PROVIDER;
  if (provider !== "cloudflare") {
    throw new Error(
      `Unsupported DNS_PROVIDER "${provider ?? ""}". Supported providers: cloudflare`,
    );
  }
  const token = env.CLOUDFLARE_API_TOKEN;
  const zoneId = env.CLOUDFLARE_ZONE_ID;
  if (!token || !zoneId) {
    throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID are required to apply");
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  for (const change of changes) {
    const response = await fetchImpl(
      `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(change),
      },
    );
    if (!response.ok) {
      throw new Error(`Cloudflare publish failed: ${response.status}`);
    }
  }
  return { applied: true, changes };
}

export interface FixtureAnswer {
  name: string;
  type: "SVCB" | "TXT";
  alpn?: string;
  port?: string;
  cap?: string;
  capSha256?: string;
  value?: string;
}

export function checkFixture(
  answers: FixtureAnswer[],
  expectedCapSha: string,
): string[] {
  const errors: string[] = [];
  const mcp = answers.find((answer) => answer.alpn === "mcp");
  const a2a = answers.find((answer) => answer.alpn === "a2a");
  if (!mcp) errors.push("missing mcp SVCB");
  if (mcp && (mcp.port !== "443" || !mcp.cap?.includes("wisestack-capabilities.json"))) {
    errors.push("mcp SVCB params");
  }
  if (mcp && mcp.capSha256 !== expectedCapSha) errors.push("cap-sha256 mismatch");
  if (!a2a || a2a.port !== "443" || !a2a.cap?.includes("agent-card.json")) {
    errors.push("a2a SVCB params");
  }
  const index = answers.find((answer) => answer.type === "TXT" && answer.value?.includes("v=aid1"));
  const ans = answers.find((answer) => answer.type === "TXT" && answer.value?.includes("v=ans1"));
  if (!index) errors.push("missing index TXT");
  if (!ans) errors.push("missing ans TXT");
  return errors;
}

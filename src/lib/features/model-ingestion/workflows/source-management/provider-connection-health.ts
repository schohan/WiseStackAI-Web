import { type Db, ObjectId } from "mongodb";
import { artificialAnalysis } from "../../../../config";
import { fetchArtificialAnalysisModels } from "../job-management/artificial-analysis-client";
import { fetchDirectProviderModels } from "../job-management/direct-provider-ingest";
import {
  fetchOpenRouterModels,
  openRouterApiRoot,
  verifyOpenRouterApiKey,
} from "../job-management/openrouter-client";
import { filterOpenRouterCatalog } from "../job-management/openrouter-ingest";
import { RegistryRefreshJobRepository } from "../job-management/registry-refresh-job.repository";
import type { RegistryRefreshJobStatus } from "../job-management/registry-refresh.schema";
import { ProviderConnectionRepository } from "./provider-connection.repository";
import {
  ProviderConnectionNotFoundError,
  type ProviderConnectionDocument,
  type ProviderConnectionView,
} from "./provider-connection.schema";
import { connectionApiKey } from "./resolve-credentials";

export interface ProviderSourceSyncAttempt {
  jobId: string;
  status: RegistryRefreshJobStatus;
  at: string;
}

export async function withLatestSourceSyncAttempts(
  db: Db,
  connections: ProviderConnectionView[],
): Promise<Array<ProviderConnectionView & { latestSyncAttempt: ProviderSourceSyncAttempt | null }>> {
  const attempts = await new RegistryRefreshJobRepository(db).findLatestByConnectionIds(
    connections.map(({ id }) => new ObjectId(id)),
  );
  return connections.map((connection) => {
    const lastSuccess = connection.lastRefreshJobId && connection.lastRefreshAt
      ? { jobId: connection.lastRefreshJobId, status: "completed" as const, at: connection.lastRefreshAt }
      : null;
    const job = attempts.get(connection.id);
    if (!job) {
      return { ...connection, latestSyncAttempt: lastSuccess };
    }
    const jobId = job.jobId.toHexString();
    // Older mixed jobs recorded only the sources that succeeded.
    const sourceFailed = job.failedProviderConnectionIds
      ? job.failedProviderConnectionIds.some((id) => id.toHexString() === connection.id)
      : job.sourceCount > 1 && lastSuccess?.jobId !== jobId;
    return {
      ...connection,
      latestSyncAttempt: {
        jobId,
        status: job.status === "completed" && sourceFailed ? "failed" : job.status,
        at: job.at.toISOString(),
      },
    };
  });
}

export interface ProviderConnectionTestResult {
  modelCount: number;
  connectionUpdatedAt: string;
}

export class ProviderConnectionTestError extends Error {
  constructor(
    message: string,
    readonly code: "SETUP_REQUIRED" | "AUTH_FAILED" | "PROVIDER_ERROR" | "TIMEOUT",
    readonly status: number,
  ) {
    super(message);
  }
}

function checkedUrl(value: string): URL {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new ProviderConnectionTestError(
      "Enter a valid HTTP(S) provider URL without embedded credentials.",
      "SETUP_REQUIRED",
      400,
    );
  }
  return url;
}

function testApiKey(connection: ProviderConnectionDocument): string {
  let storedKey: string | undefined;
  try {
    storedKey = connectionApiKey(connection);
  } catch {
    throw new ProviderConnectionTestError(
      "The stored credentials could not be read. Re-enter the API key and test again.",
      "SETUP_REQUIRED",
      400,
    );
  }
  if (storedKey) return storedKey;

  // Environment credentials belong to the operator-configured endpoint. A custom
  // endpoint needs a key explicitly stored on this source.
  if (connection.adapter === "artificial-analysis" && artificialAnalysis.apiKey) {
    const configured = checkedUrl(artificialAnalysis.modelsUrl);
    const target = checkedUrl(connection.modelsUrl?.trim() || configured.href);
    if (target.href === configured.href) return artificialAnalysis.apiKey;
  }

  throw new ProviderConnectionTestError(
    "Save an API key on this source before testing the connection.",
    "SETUP_REQUIRED",
    400,
  );
}

export async function checkProviderConnection(
  connection: ProviderConnectionDocument,
  request: typeof fetch = fetch,
): Promise<ProviderConnectionTestResult> {
  const apiKey = testApiKey(connection);
  const signal = AbortSignal.timeout(10_000);
  const probe: typeof fetch = async (input, init) => {
    const response = await request(checkedUrl(String(input)), { ...init, redirect: "error" });
    if (response.ok) return response;
    void response.body?.cancel().catch(() => {});
    if (response.status === 401 || response.status === 403) {
      throw new ProviderConnectionTestError(
        "The provider rejected these credentials. Check the API key and its permissions.",
        "AUTH_FAILED",
        422,
      );
    }
    throw new ProviderConnectionTestError(
      `The provider returned HTTP ${response.status}. Check the source URLs and try again.`,
      "PROVIDER_ERROR",
      502,
    );
  };

  let modelCount: number;
  try {
    if (connection.adapter === "openrouter") {
      const root = openRouterApiRoot(connection);
      await verifyOpenRouterApiKey(apiKey, root, signal, probe);
      modelCount = filterOpenRouterCatalog(
        await fetchOpenRouterModels(signal, apiKey, root, probe),
        connection.modelCreatorKeys,
      ).length;
    } else if (connection.adapter === "artificial-analysis") {
      modelCount = (await fetchArtificialAnalysisModels(signal, apiKey, connection.modelsUrl, probe)).length;
    } else {
      if (!connection.apiBaseUrl?.trim()) {
        throw new ProviderConnectionTestError(
          "Enter an API base URL for inference before testing this source.",
          "SETUP_REQUIRED",
          400,
        );
      }
      checkedUrl(connection.apiBaseUrl);
      modelCount = (await fetchDirectProviderModels(connection, apiKey, signal, probe)).length;
    }
  } catch (err) {
    if (err instanceof ProviderConnectionTestError) throw err;
    if (signal.aborted) {
      throw new ProviderConnectionTestError("The provider did not respond in time.", "TIMEOUT", 504);
    }
    throw new ProviderConnectionTestError(
      "The provider could not be reached or returned an invalid catalog. Check the source URLs and adapter.",
      "PROVIDER_ERROR",
      502,
    );
  }

  return { modelCount, connectionUpdatedAt: connection.updatedAt.toISOString() };
}

export async function testStoredProviderConnection(
  db: Db,
  id: string,
): Promise<ProviderConnectionTestResult> {
  if (!ObjectId.isValid(id)) throw new ProviderConnectionNotFoundError(id);
  const connection = await new ProviderConnectionRepository(db).findById(new ObjectId(id));
  if (!connection) throw new ProviderConnectionNotFoundError(id);
  return checkProviderConnection(connection);
}

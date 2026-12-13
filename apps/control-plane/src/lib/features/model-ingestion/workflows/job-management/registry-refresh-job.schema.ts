export const REGISTRY_REFRESH_JOB = "registry_refresh";

/** Only one registry refresh runs at a time, platform-wide. */
export const REGISTRY_REFRESH_ACTIVE_KEY = "registry_refresh";

export interface RegistryRefreshJobPayload {
  /** The `registryRefreshJobs` document the worker runs and updates. */
  refreshJobId: string;
}

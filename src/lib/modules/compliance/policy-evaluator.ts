import type {
  ModelDocument,
  ProviderDocument,
} from "../../features/model-registry/workflows/catalog/model-registry.schema";
import type {
  ComplianceEvaluation,
  ComplianceFramework,
  CompliancePolicyDocument,
} from "./compliance.schema";

const FRAMEWORK_FIELD: Record<ComplianceFramework, "hipaa" | "gdpr" | "soc2"> = {
  HIPAA: "hipaa",
  GDPR: "gdpr",
  SOC2: "soc2",
};

function normalized(values: string[] | undefined): Set<string> {
  return new Set((values ?? []).map((value) => value.trim().toLowerCase()).filter(Boolean));
}

/** Pure, shared evaluator. Unknown registry metadata always requires manual review. */
export function evaluateModelCompliance(
  model: ModelDocument,
  provider: ProviderDocument | undefined,
  policies: CompliancePolicyDocument[],
): ComplianceEvaluation {
  const active = policies.filter((policy) => policy.status === "active");
  if (active.length === 0) {
    return { decision: "compliant", reasons: [], policyIds: [], evaluatedAt: new Date() };
  }

  const failures: string[] = [];
  const unknowns: string[] = [];
  const providerKeys = normalized(provider ? [provider.slug, provider.name] : []);
  const regions = normalized([
    ...(model.compliance?.dataResidency ?? []),
    ...(provider?.regions ?? []),
    ...(provider?.dataProcessingLocations ?? []),
  ]);

  for (const policy of active) {
    for (const framework of policy.frameworks) {
      const value = model.compliance?.[FRAMEWORK_FIELD[framework]];
      if (value === false) failures.push(`${framework} is not supported`);
      if (value == null) unknowns.push(`${framework} status is unknown`);
    }

    const deniedProviders = normalized(policy.deniedProviders);
    if ([...providerKeys].some((key) => deniedProviders.has(key))) {
      failures.push("Provider is denied");
    }
    const allowedProviders = normalized(policy.allowedProviders);
    if (allowedProviders.size > 0) {
      if (providerKeys.size === 0) unknowns.push("Provider identity is unknown");
      else if (![...providerKeys].some((key) => allowedProviders.has(key))) {
        failures.push("Provider is not allowlisted");
      }
    }

    const deniedRegions = normalized(policy.deniedRegions);
    if ([...regions].some((region) => deniedRegions.has(region))) {
      failures.push("A processing region is denied");
    }
    const allowedRegions = normalized(policy.allowedRegions);
    if (allowedRegions.size > 0) {
      if (regions.size === 0) unknowns.push("Processing region is unknown");
      else if ([...regions].some((region) => !allowedRegions.has(region))) {
        failures.push("A processing region is not allowlisted");
      }
    }
  }

  return {
    decision: failures.length > 0
      ? "noncompliant"
      : unknowns.length > 0
        ? "manual_review"
        : "compliant",
    reasons: [...new Set([...failures, ...unknowns])],
    policyIds: active.map((policy) => policy._id.toString()),
    evaluatedAt: new Date(),
  };
}

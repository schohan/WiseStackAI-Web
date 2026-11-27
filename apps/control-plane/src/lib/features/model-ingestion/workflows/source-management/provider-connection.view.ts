import { artificialAnalysis, openRouter } from "../../../../config";
import type {
  CredentialSource,
  ProviderConnectionAdapter,
  ProviderConnectionDocument,
  ProviderConnectionView,
} from "./provider-connection.schema";

export function environmentFallbackAvailable(adapter: ProviderConnectionAdapter): boolean {
  if (adapter === "openrouter") return Boolean(openRouter.apiKey);
  if (adapter === "artificial-analysis") return Boolean(artificialAnalysis.apiKey);
  return false;
}

export function credentialSourceFor(
  doc: Pick<ProviderConnectionDocument, "adapter" | "credentials">,
): CredentialSource {
  if (doc.credentials?.apiKey?.ciphertext || doc.credentials?.secretKey?.ciphertext) {
    return "database";
  }
  // OpenRouter refresh reads the key from this row. An env var is not a configured source.
  if (doc.adapter !== "openrouter" && environmentFallbackAvailable(doc.adapter)) return "environment";
  return "missing";
}

export function toProviderConnectionView(doc: ProviderConnectionDocument): ProviderConnectionView {
  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description ?? "",
    adapter: doc.adapter,
    website: doc.website ?? null,
    apiBaseUrl: doc.apiBaseUrl ?? null,
    modelsUrl: doc.modelsUrl ?? null,
    docsUrl: doc.docsUrl ?? null,
    termsUrl: doc.termsUrl ?? null,
    catalogProviderSlug: doc.catalogProviderSlug ?? null,
    modelCreatorKeys: doc.modelCreatorKeys ?? [],
    status: doc.status,
    apiKeyConfigured: Boolean(doc.credentials?.apiKey?.ciphertext),
    secretKeyConfigured: Boolean(doc.credentials?.secretKey?.ciphertext),
    credentialSource: credentialSourceFor(doc),
    lastRefreshJobId: doc.lastRefreshJobId ? doc.lastRefreshJobId.toString() : null,
    lastRefreshAt: doc.lastRefreshAt ? doc.lastRefreshAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

/** Fields safe to write to the audit log. */
export function providerConnectionAuditSnapshot(
  view: ProviderConnectionView,
): Record<string, unknown> {
  return {
    name: view.name,
    slug: view.slug,
    description: view.description,
    adapter: view.adapter,
    website: view.website,
    apiBaseUrl: view.apiBaseUrl,
    modelsUrl: view.modelsUrl,
    docsUrl: view.docsUrl,
    termsUrl: view.termsUrl,
    catalogProviderSlug: view.catalogProviderSlug,
    modelCreatorKeys: view.modelCreatorKeys,
    status: view.status,
    apiKeyConfigured: view.apiKeyConfigured,
    secretKeyConfigured: view.secretKeyConfigured,
    credentialSource: view.credentialSource,
  };
}

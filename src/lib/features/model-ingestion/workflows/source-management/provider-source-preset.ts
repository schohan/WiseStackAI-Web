import { z } from "zod";
import { isAggregateAdapter, PROVIDER_CONNECTION_ADAPTERS } from "./provider-connection.schema.js";

export const PROVIDER_SOURCE_PRESETS_COLLECTION = "providerSourcePresets";

const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const publicUrlSchema = z.url({ protocol: /^https$/ }).pipe(
  z.string().refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }, "Use a public HTTPS URL without credentials"),
);
const textSchema = z.string().trim().min(1);

const presetFields = {
  id: slugSchema,
  name: textSchema,
  description: textSchema,
  kind: z.enum(["inference", "enrichment"]),
  docsUrl: publicUrlSchema.optional(),
};

const providerSourcePresetSchema = z.discriminatedUnion("availability", [
  z.strictObject({
    ...presetFields,
    availability: z.literal("available"),
    defaults: z.strictObject({
      slug: slugSchema,
      adapter: z.enum(PROVIDER_CONNECTION_ADAPTERS),
      catalogProviderSlug: slugSchema.optional(),
      apiBaseUrl: publicUrlSchema.optional(),
      modelsUrl: publicUrlSchema.optional(),
      website: publicUrlSchema.optional(),
      termsUrl: publicUrlSchema.optional(),
    }),
  }),
  z.strictObject({
    ...presetFields,
    availability: z.literal("unavailable"),
    unavailableReason: textSchema,
  }),
]).superRefine((preset, ctx) => {
  if (preset.availability === "unavailable") return;
  const { adapter, apiBaseUrl, catalogProviderSlug } = preset.defaults;
  const requiresCatalogProvider = !isAggregateAdapter(adapter);
  if (Boolean(catalogProviderSlug) !== requiresCatalogProvider) {
    ctx.addIssue({
      code: "custom",
      path: ["defaults", "catalogProviderSlug"],
      message: requiresCatalogProvider
        ? "Direct presets require a catalog provider slug"
        : "Aggregate presets must omit the catalog provider slug",
    });
  }
  if (preset.kind === "inference" && !apiBaseUrl) {
    ctx.addIssue({
      code: "custom",
      path: ["defaults", "apiBaseUrl"],
      message: "Inference presets require an API base URL",
    });
  }
  if ((preset.kind === "enrichment") !== (adapter === "artificial-analysis")) {
    ctx.addIssue({ code: "custom", path: ["kind"], message: "Preset kind must match the adapter" });
  }
});

export const providerSourcePresetsSchema = z.array(providerSourcePresetSchema).min(1).superRefine((presets, ctx) => {
  const ids = new Set<string>();
  for (const [index, { id }] of presets.entries()) {
    if (ids.has(id)) {
      ctx.addIssue({ code: "custom", path: [index, "id"], message: `Duplicate preset ID: ${id}` });
    }
    ids.add(id);
  }
});

export type ProviderSourcePreset = z.infer<typeof providerSourcePresetSchema>;

export interface ProviderSourcePresetDocument {
  _id: string;
  position: number;
  preset: ProviderSourcePreset;
}

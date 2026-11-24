import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { discoveryCapabilitiesFromInferenceDoc } from "./inference-registry.service";
import {
  DEFAULT_DISCOVERY_CATEGORIES,
  matchesDiscoveryTasks,
  matchingDiscoveryRules,
} from "./discovery-categories";
import { countDiscoveryMatches } from "./discovery-facets";
import { discoveryCategoriesSchema } from "./discovery-config";

const rag = DEFAULT_DISCOVERY_CATEGORIES[0];

describe("model discovery", () => {
  it("ships valid categories and filters Search & RAG by role", () => {
    expect(discoveryCategoriesSchema.safeParse(DEFAULT_DISCOVERY_CATEGORIES).success).toBe(true);
    expect(matchesDiscoveryTasks(rag.tasks, ["Embedding"])).toBe(true);
    expect(matchesDiscoveryTasks(rag.tasks, ["Reranking"])).toBe(true);
    expect(matchesDiscoveryTasks(rag.tasks, ["Chat", "Text-to-text"])).toBe(false);

    const grounded = rag.tasks.filter((task) => task.id === "grounded-qa");
    expect(matchesDiscoveryTasks(grounded, ["Embedding", "Chat"])).toBe(false);
    expect(matchesDiscoveryTasks(grounded, ["grounded-question-answering"])).toBe(true);
  });

  it("counts refined discovery matches without double-counting models that match multiple tasks", () => {
    const models = [
      { capabilities: ["Embedding", "Reranking"], vision: true },
      { capabilities: ["Embedding"], vision: false },
      { capabilities: ["Chat"], vision: true },
    ];
    const counts = countDiscoveryMatches(models, [rag], (model) => model.capabilities, (model) => model.vision);

    expect(counts.all).toBe(2);
    expect(counts.categories[rag.id]).toBe(1);
    expect(counts.tasks[rag.id]).toEqual({ embeddings: 1, reranking: 1, "grounded-qa": 0 });
  });

  it("requires all capabilities in one rule and accepts alternative rules", () => {
    const tasks = [{
      id: "visual-qa",
      label: "Visual Q&A",
      rules: [["Vision", "Chat"], ["Object Detection"]],
    }];
    expect(matchesDiscoveryTasks(tasks, ["Vision"])).toBe(false);
    expect(matchesDiscoveryTasks(tasks, ["object-detection"])).toBe(true);
    expect(matchingDiscoveryRules(tasks, ["vision", "chat"])).toEqual([
      { task: "Visual Q&A", rule: ["Vision", "Chat"] },
    ]);
  });

  it("finds general-purpose candidates without implying dedicated document or extraction capabilities", () => {
    const classification = DEFAULT_DISCOVERY_CATEGORIES.find((category) => category.id === "classification-extraction")!;
    const documents = DEFAULT_DISCOVERY_CATEGORIES.find((category) => category.id === "documents")!;
    const capabilities = discoveryCapabilitiesFromInferenceDoc({
      _id: new ObjectId(),
      capabilities: ["structured outputs"],
      architecture: { input_modalities: ["text", "file"], output_modalities: ["text"] },
    });

    expect(matchingDiscoveryRules(classification.tasks, capabilities).map((match) => match.task)).toEqual([
      "Structured text output",
    ]);
    expect(matchingDiscoveryRules(documents.tasks, capabilities).map((match) => match.task)).toEqual([
      "Read documents",
    ]);

    const legacyOffering = discoveryCapabilitiesFromInferenceDoc({
      _id: new ObjectId(),
      capabilities: ["Document", "Text-to-text"],
    });
    expect(matchesDiscoveryTasks(documents.tasks, legacyOffering)).toBe(true);

    const fileOutputOnly = discoveryCapabilitiesFromInferenceDoc({
      _id: new ObjectId(),
      architecture: { input_modalities: ["text"], output_modalities: ["text", "file"] },
    });
    expect(matchesDiscoveryTasks(documents.tasks, fileOutputOnly)).toBe(false);
  });

  it("uses provider evidence and keeps video generation out of analysis", () => {
    const imageVideo = DEFAULT_DISCOVERY_CATEGORIES.find((category) => category.id === "image-video")!;
    const analyze = imageVideo.tasks.filter((task) => task.id === "analyze");
    const generation = discoveryCapabilitiesFromInferenceDoc({
      _id: new ObjectId(),
      architecture: { input_modalities: ["text", "image"], output_modalities: ["video"] },
    });
    expect(matchesDiscoveryTasks(imageVideo.tasks, generation)).toBe(true);
    expect(matchesDiscoveryTasks(analyze, generation)).toBe(false);

    const understanding = discoveryCapabilitiesFromInferenceDoc({
      _id: new ObjectId(),
      architecture: { input_modalities: ["video"], output_modalities: ["text"] },
    });
    expect(matchesDiscoveryTasks(analyze, understanding)).toBe(true);
    expect(matchesDiscoveryTasks(rag.tasks, understanding)).toBe(false);
  });
});

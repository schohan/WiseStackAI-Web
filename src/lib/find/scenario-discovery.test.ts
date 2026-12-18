import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { DEFAULT_DISCOVERY_CATEGORIES, matchesDiscoveryTasks } from "../features/model-registry/workflows/catalog/discovery-categories";
import { discoveryCapabilitiesFromInferenceDoc } from "../features/model-registry/workflows/catalog/inference-registry.service";
import { BENCHMARK_SCENARIO_SEEDS } from "../modules/benchmark-scenarios/benchmark-scenario.catalog";
import { resolveScenarioDiscovery } from "./scenario-discovery";

const offering = (input: string[], output: string[], capabilities: string[] = [], parameters: string[] = []) =>
	discoveryCapabilitiesFromInferenceDoc({
		_id: new ObjectId(),
		architecture: { input_modalities: input, output_modalities: output },
		capabilities,
		supported_parameters: parameters,
	});

/** The kinds of model the live catalogue holds: general models carry modality tags, never specialist task tags. */
const catalogue: Record<string, string[]> = {
	text: offering(["text"], ["text"], ["structured outputs"], ["tools"]),
	vision: offering(["text", "image"], ["text"], ["structured outputs"], ["tools"]),
	embedding: ["Embedding"],
	reranking: ["Reranking"],
	imageGeneration: ["Text-to-image"],
	videoGeneration: ["Text-to-video"],
	transcription: ["Speech-to-text"],
	speech: ["Text-to-speech"],
};
const capabilities = Object.values(catalogue);
const resolve = (preset: Parameters<typeof resolveScenarioDiscovery>[0], models = capabilities) =>
	resolveScenarioDiscovery(preset, DEFAULT_DISCOVERY_CATEGORIES, models);
const listed = (scenarioId: string) => {
	const scenario = BENCHMARK_SCENARIO_SEEDS.find((entry) => entry.id === scenarioId)!;
	const tasks = resolve(scenario.discovery)!.tasks;
	return Object.keys(catalogue).filter((kind) => matchesDiscoveryTasks(tasks, catalogue[kind]));
};

describe("resolveScenarioDiscovery", () => {
	it.each(BENCHMARK_SCENARIO_SEEDS.filter((scenario) => scenario.discovery).map((scenario) => [scenario.id, scenario.discovery!] as const))(
		"%s opens with at least one matching model",
		(_id, discovery) => {
			const result = resolve(discovery)!;
			// A named task, not the "every model" last resort.
			expect(result.taskId || result.untagged === null).toBeTruthy();
			expect(capabilities.some((entry) => matchesDiscoveryTasks(result.tasks, entry))).toBe(true);
		},
	);

	it("falls back to models that can do the work, not to the rest of the category", () => {
		expect(listed("ENTITY_EXTRACTION")).toEqual(["text", "vision"]);
		expect(listed("DOC_QA")).toEqual(["text", "vision"]);
		expect(listed("BIAS_DETECTION")).toEqual(["text", "vision"]);
		expect(listed("DOCUMENT_EXTRACTION")).toEqual(["vision"]);
		expect(listed("SPEECH_TRANSLATION")).toEqual(["transcription"]);
	});

	it("names the task no model is tagged for, and prefers tagged models once there are some", () => {
		const entities = { categoryId: "classification-extraction", taskId: "entities" };
		expect(resolve(entities)).toMatchObject({ taskId: "structured-output", untagged: "Extract entities" });
		expect(resolve(entities, [...capabilities, ["Token Classification"]])).toMatchObject({ taskId: "entities", untagged: null });
	});

	it("lists every model when the general task matches nothing either", () => {
		expect(resolve({ categoryId: "safety-privacy", taskId: "pii" }, [["Embedding"]])).toEqual({
			categoryId: "", taskId: "", tasks: [], untagged: "Detect or redact PII",
		});
	});

	it("keeps the scenario's task until models load, and ignores ids an admin removed", () => {
		expect(resolve({ categoryId: "safety-privacy", taskId: "pii" }, [])).toMatchObject({ taskId: "pii", untagged: null });
		expect(resolve({ categoryId: "gone" })).toBeNull();
		expect(resolve({ categoryId: "search-rag", taskId: "gone" })).toMatchObject({ categoryId: "search-rag", taskId: "", untagged: null });
		expect(resolve(null)).toBeNull();
	});
});

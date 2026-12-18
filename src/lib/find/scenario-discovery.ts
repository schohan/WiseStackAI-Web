import {
	matchesDiscoveryTasks,
	type DiscoveryCategory,
	type DiscoveryTask,
} from "../features/model-registry/workflows/catalog/discovery-categories";

export interface DiscoveryPreset {
	categoryId: string;
	taskId?: string;
}

/** The task filter a scenario opens the model list with. */
export interface ScenarioDiscovery {
	/** Empty when nothing narrower matches, so every model is listed. */
	categoryId: string;
	taskId: string;
	/** The tasks the list is narrowed to. Empty when every model is listed. */
	tasks: DiscoveryTask[];
	/** The scenario's own task or category when no model is tagged for it, so the list shows something else. */
	untagged: string | null;
}

/**
 * Where to look when no model is tagged for a scenario's task. Task rules need specialist tags
 * ("Named Entity Recognition", "PII Detection") that general models don't carry, though they do the work.
 * Keyed by `category/task`, or by category for all of its tasks.
 */
const GENERAL_TASKS: Record<string, { categoryId: string; taskId: string }> = {
	"search-rag/grounded-qa": { categoryId: "chat-text", taskId: "chat" },
	"chat-text": { categoryId: "chat-text", taskId: "writing" },
	"classification-extraction": { categoryId: "classification-extraction", taskId: "structured-output" },
	documents: { categoryId: "image-video", taskId: "analyze" },
	"coding-agents": { categoryId: "chat-text", taskId: "chat" },
	"safety-privacy": { categoryId: "chat-text", taskId: "chat" },
	"speech-audio/translate": { categoryId: "speech-audio", taskId: "transcribe" },
};

/** Look up a preset. Null when an admin removed its category; a removed task widens to the category. */
function findPreset(categories: readonly DiscoveryCategory[], preset: DiscoveryPreset) {
	const category = categories.find((entry) => entry.id === preset.categoryId);
	if (!category) return null;
	const task = category.tasks.find((entry) => entry.id === preset.taskId);
	return {
		filter: { categoryId: category.id, taskId: task?.id ?? "", tasks: task ? [task] : category.tasks },
		label: task?.label ?? category.label,
	};
}

/**
 * The filter a scenario starts from: its own task when any model is tagged for it, else the general
 * task that covers it, else every model. `modelCapabilities` is one entry per model on offer; while it
 * is empty (not loaded, or none allowed) the scenario's own task is kept.
 */
export function resolveScenarioDiscovery(
	preset: DiscoveryPreset | null | undefined,
	categories: readonly DiscoveryCategory[],
	modelCapabilities: readonly (readonly string[])[],
): ScenarioDiscovery | null {
	const own = preset ? findPreset(categories, preset) : null;
	if (!own) return null;
	const hasModels = (tasks: readonly DiscoveryTask[]) =>
		modelCapabilities.some((capabilities) => matchesDiscoveryTasks(tasks, capabilities));
	if (modelCapabilities.length === 0 || hasModels(own.filter.tasks)) return { ...own.filter, untagged: null };

	const target = GENERAL_TASKS[`${own.filter.categoryId}/${own.filter.taskId}`] ?? GENERAL_TASKS[own.filter.categoryId];
	const general = target ? findPreset(categories, target)?.filter : null;
	// Without its task, the general category could list models that don't fit, so it isn't used.
	if (general?.taskId && hasModels(general.tasks)) return { ...general, untagged: own.label };
	return { categoryId: "", taskId: "", tasks: [], untagged: own.label };
}

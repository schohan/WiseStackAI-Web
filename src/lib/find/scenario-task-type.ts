/**
 * Maps catalog scenario categories to preset requirement task types
 * for registry matching.
 */
const CATEGORY_TASK_TYPE: Record<string, string> = {
	Safety: "classification",
	Security: "classification",
	RAG: "chat",
	Multimodal: "multimodal",
	Text: "summarization",
	NLP: "extraction",
	Agents: "reasoning",
	Developer: "code",
	FinOps: "classification",
	Monitoring: "classification",
};

const DEFAULT_TASK_TYPE = "chat";

export function taskTypeForScenarioCategory(category: string): string {
	return CATEGORY_TASK_TYPE[category] ?? DEFAULT_TASK_TYPE;
}

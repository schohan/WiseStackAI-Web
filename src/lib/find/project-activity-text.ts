/** A project's running watches and contents in words, for the archive and delete rows. */
import type { ProjectActivity, ProjectContents } from "../modules/projects/project-activity";

function list(parts: [number, string, string][]): string {
	const words = parts.filter(([count]) => count > 0).map(([count, one, many]) => `${count} ${count === 1 ? one : many}`);
	return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? "");
}

/** "3 answer checks and 1 new model watch", or "" when nothing is on. */
export const activitySummary = (activity: ProjectActivity) =>
	list([
		[activity.answerChecks, "answer check", "answer checks"],
		[activity.newModelWatches, "new model watch", "new model watches"],
		[activity.approvedWatches, "approved model watch", "approved model watches"],
	]);

/** "4 comparisons and 1 dataset", or "" when the project is empty. */
export const contentsSummary = (contents: ProjectContents) =>
	list([
		[contents.comparisons, "comparison", "comparisons"],
		[contents.benchmarks, "dataset test or decision", "dataset tests and decisions"],
		[contents.datasets, "dataset", "datasets"],
		[contents.prompts, "prompt", "prompts"],
	]);

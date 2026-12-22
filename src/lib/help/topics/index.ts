import type { HelpTopic } from "../types";
import { adminTopics } from "./admin";
import { benchmarkTopics } from "./benchmarks";
import { datasetTopics } from "./datasets";
import { projectTopics } from "./projects";
import { settingsTopics } from "./settings";
import { workspaceTopics } from "./workspace";

const topics = {
	...projectTopics,
	...benchmarkTopics,
	...datasetTopics,
	...workspaceTopics,
	...settingsTopics,
	...adminTopics,
};

export type HelpTopicId = keyof typeof topics;

/** All the help in the app. Loaded only when someone opens the panel. */
export const HELP_TOPICS: Record<HelpTopicId, HelpTopic> = topics;

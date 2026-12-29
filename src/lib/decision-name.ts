/** What a decision made from a comparison alone is called in lists, emails and its own page. */
export function decisionName(modelName: string): string {
	return `${modelName}, chosen without a dataset test`;
}

/** The name as shown now: records saved before the wording changed end in ", picked without a benchmark". */
export function shownRecordName(name: string): string {
	return name.replace(/, picked without a benchmark$/, ", chosen without a dataset test");
}

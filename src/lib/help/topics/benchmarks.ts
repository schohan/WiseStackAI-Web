import type { HelpTopic } from "../types";

export const benchmarkTopics = {
	benchmarks: {
		title: "Benchmarks",
		subtitle: "Score models on your own test cases.",
		purpose: "A benchmark sends every case in a dataset to each model you pick, scores the answers and ranks the models. Use one when you need evidence for a decision.",
		sections: [
			{
				title: "How to read the list",
				items: [
					{ term: "Needs model shortlist, Ready for dataset", text: "setup isn't finished, so nothing has run or been charged." },
					{ term: "Run in progress", text: "models are answering. Open it to see how far it is." },
					{ term: "Run failed", text: "the latest run didn't finish. Open it for the reason, then run it again." },
					{ term: "Review recommendation", text: "a run finished and no model has been submitted from it yet." },
					{ term: "Awaiting approval, Changes requested", text: "a model was submitted. An approver reviews it, or has sent it back with a note." },
					{ term: "Drift re-benchmark", text: "a run started by an alert about the approved model." },
				],
			},
			{
				title: "What the menu does",
				items: [
					{ term: "Archive", text: "hides the benchmark and keeps its results." },
					{ term: "Delete", text: "removes it with its runs and results. A draft is discarded instead." },
				],
			},
		],
	},
	"benchmark-new": {
		title: "New benchmark",
		subtitle: "Scenario, models, dataset, run.",
		purpose: "Four short steps set up a benchmark. Your draft is saved in this browser as you go, and nothing is charged until you run it.",
		sections: [
			{
				title: "1. Scenario",
				items: [{ text: "The task your product does, such as answering support questions. It narrows the models and datasets offered next, and suggests scores." }],
			},
			{
				title: "2. Models",
				items: [
					{ text: "Pick two or more. Include the one you use now, so you can see what a change would gain." },
					{ text: "Each model multiplies the cost, so leave out ones you would never use." },
				],
			},
			{
				title: "3. Dataset",
				items: [
					{ text: "Datasets that fit the scenario come first. Pick a version, and preview its cases if you are unsure." },
					{ text: "Aim for 20 cases or more. Fewer can only hint at a winner." },
				],
			},
			{
				title: "4. Run: what to score",
				items: [
					{ term: "Suggested scores", text: "a sensible start for this dataset." },
					{ term: "Uses a judge", text: "another model reads each answer and scores it. Adds half a credit for each answer, however many of these you tick." },
					{ term: "Judge model", text: "pick one you aren't comparing. A model can't be ranked if it is also the judge." },
					{ term: "How many cases", text: "Quick check runs 20, to catch setup mistakes cheaply. Full run uses them all." },
					{ term: "Answers per case", text: "one is enough for most work. Three shows how steady a model is, at three times the cost." },
				],
			},
			{
				title: "4. Run: prompt and limits",
				items: [
					{ term: "Prompt", text: "sent with every case. Without one, the dataset's inputs are sent as they are." },
					{ term: "Average latency (ms)", text: "optional. Models slower than this still run and get scores, but aren't recommended. 2000 means 2 seconds." },
					{ term: "Cost per request (USD)", text: "optional. Works the same way, for price. For example 0.01 is one cent." },
					{ term: "Benchmark name", text: "optional. What it will decide is worth a line too, for whoever approves the result." },
					{ term: "Advanced", text: "temperature, retries, time limits and other settings few runs need. Each has its own help icon." },
				],
			},
			{
				title: "Cost",
				items: [{ text: "Models × cases × answers per case, at 1 credit each, plus half a credit each if a judge is used. The total is on the run button." }],
			},
		],
	},
	"benchmark-detail": {
		title: "Benchmark",
		subtitle: "Where it stands, its runs and its setup.",
		purpose: "This page shows what the benchmark needs next, every run it has had, and the setup each new run will use.",
		sections: [
			{
				title: "Where it stands",
				items: [
					{ term: "Setup isn't finished", text: "the page lists what is missing." },
					{ term: "Choose a model", text: "a run is done. Review the results and choose a model." },
					{ term: "Waiting for approval", text: "someone with approval rights reviews it. Once approved, it becomes the model you watch." },
					{ term: "Changes requested", text: "read the reviewer's note, then change the pick or your reason and send it again." },
				],
			},
			{
				title: "Schedule",
				note: "Shown once setup is finished. Anyone who can run benchmarks can change it.",
				items: [
					{ term: "Repeat", text: "how often the benchmark runs again on its own. The first run comes one interval after you save. Each run uses credits like any other." },
					{ term: "The fastest allowed", text: "set by the platform or your organization. A schedule saved before a limit was tightened runs at the limit. Runs you start yourself aren't limited." },
					{ term: "The last scheduled run didn't start", text: "the reason follows, such as too few credits. Nothing was charged, and it tries again at the next interval." },
				],
			},
			{
				title: "Run history",
				items: [
					{ term: "Scheduled run", text: "a run the schedule started." },
					{ term: "Prompt version", text: "the version that run sent. It can differ from the one the benchmark uses now." },
					{ term: "Drift re-benchmark", text: "a run started from an alert, to test a model that costs less or has changed." },
				],
			},
			{
				title: "Changing the setup",
				items: [
					{ term: "Run again", text: "repeats the same setup." },
					{ term: "Copy and edit", text: "makes a new draft you can change. The original and its results stay as they are, so results remain comparable." },
				],
			},
		],
	},
	"benchmark-results": {
		title: "Run results",
		subtitle: "Which model did best, and how sure you can be.",
		purpose: "Each row sums up one model's results on the dataset used for this run. Read the scores with their margins, look at a few real answers, then choose.",
		sections: [
			{
				title: "Scores",
				items: [
					{ term: "Order", text: "the leader comes first, by the run's own scoring rules. Select a column heading to sort by it, again to reverse, and once more to go back." },
					{ term: "Bold", text: "the best score in that column." },
					{ term: "Reference overlap", text: "the share of the expected answer's words found in the model's answer. A correct answer in other words scores lower." },
					{ term: "JSON format compliance", text: "whether the answer is valid JSON of the expected shape. It doesn't check that the values are right." },
					{ term: "Criteria met", text: "how many of the dataset's checks for a good answer a judge model said yes to." },
					{ term: "Faithfulness", text: "the share of what the answer claims that the given passages support. Low means the model made things up." },
				],
			},
			{
				title: "How sure you can be",
				items: [
					{ term: "±", text: "about how far the score could be off, 95% of the time. If two models' ranges overlap, treat them as level." },
					{ term: "n", text: "how many records were scored." },
					{ term: "Limited evidence", text: "fewer than 20 examples. Add more before a decision that matters." },
				],
			},
			{
				title: "Comparing, cost and speed",
				items: [
					{ term: "Compare against", text: "shows the others as a difference from the model you choose. +2 pp means 2 percentage points better. It changes only what you see here." },
					{ term: "Run cost", text: "what this model cost at the provider for the whole run." },
					{ term: "Mean latency", text: "its average response time." },
					{ term: "Projected monthly", text: "the cost at the request volume in the project's workload plan. It is only as good as that plan." },
				],
			},
			{
				title: "Ticket routing runs",
				items: [
					{ term: "Both checks passed", text: "the model got the topic and the queue right. Counts are out of every ticket attempt." },
					{ term: "Invalid output", text: "an answer that couldn't be read as a topic and queue." },
					{ term: "Failed calls", text: "attempts that got no answer at all." },
				],
			},
			{
				title: "Recommendations",
				items: [
					{ term: "Highest score", text: "the best quality in this run." },
					{ term: "Lowest cost", text: "the cheapest total run." },
					{ term: "Best value", text: "the most quality for each dollar." },
					{ term: "Choose this model, or Submit for approval", text: "makes it the approved model, or proposes it when your organization requires approvals. The approved model is the one watched for changes." },
				],
			},
			{
				title: "Records",
				items: [{ text: "Open Records to read each input with every model's answer. Low scores shows the weakest first, which is the quickest way to see how a model fails." }],
			},
		],
	},
} satisfies Record<string, HelpTopic>;

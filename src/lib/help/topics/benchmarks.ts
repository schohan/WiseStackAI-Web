import type { HelpTopic } from "../types";

export const benchmarkTopics = {
	"dataset-test-new": {
		title: "Test models on a dataset",
		subtitle: "Scenario, dataset, models, run.",
		purpose: "Use this when you already have test cases. Every case goes to each model you pick, the answers are scored and the models are ranked. Nothing is charged until you run it.",
		sections: [
			{
				title: "What to pick",
				items: [
					{ term: "Scenario", text: "the task your product does, such as answering support questions. It decides which models and datasets are offered, and which scores are suggested." },
					{ term: "Dataset", text: "the ones that fit the scenario come first. Aim for 20 cases or more; fewer can only hint at a winner." },
					{ term: "Models", text: "include the one you use now, so you can see what a change would gain. Each model adds to the cost." },
				],
			},
			{
				title: "Change scoring",
				note: "The defaults suit a first test, and the page says what they are.",
				items: [
					{ term: "Suggested scores", text: "a sensible start for this dataset." },
					{ term: "Uses a judge", text: "another model reads each answer and scores it. Adds half a credit for each answer, however many of these you tick." },
					{ term: "Judge model", text: "pick one you aren't comparing. A model can't be ranked if it is also the judge." },
					{ term: "How many cases", text: "Quick check runs 20, to catch setup mistakes cheaply. Full run uses them all." },
					{ term: "Answers per case", text: "one is enough for most work. Three shows how steady a model is, at three times the cost." },
					{ term: "Prompt", text: "sent with every case. Without one, the dataset's inputs are sent as they are." },
					{ term: "Must-haves", text: "optional limits on average latency and cost per request, taken from the comparison if it has them. Models past them still run and get scores, but aren't recommended." },
				],
			},
			{
				title: "Cost",
				items: [{ text: "Models × cases × answers per case, at 1 credit each, plus half a credit each if a judge is used. The total is shown before you run." }],
			},
			{
				title: "Not ready to run?",
				items: [{ term: "Save for later", text: "keeps the setup in the project's Model Comparison list as Setup started. Leaving without it loses what you picked." }],
			},
		],
	},
	"benchmark-detail": {
		title: "Dataset test",
		subtitle: "Where it stands, its runs and its setup.",
		purpose: "This page shows what the test needs next, every run it has had, and the setup each new run will use.",
		sections: [
			{
				title: "Where it stands",
				items: [
					{ term: "Setup isn't finished", text: "the page lists what is missing." },
					{ term: "Choose a model", text: "a run is done. Review the results and choose a model." },
					{ term: "Waiting for approval", text: "someone with approval rights reviews it. Once approved, it becomes the model you watch." },
					{ term: "Changes requested", text: "read the reviewer's note, then change the model or your reason and send it again." },
				],
			},
			{
				title: "Schedule",
				note: "Shown once setup is finished. Anyone who can run dataset tests can change it.",
				items: [
					{ term: "Repeat", text: "how often the test runs again on its own. The first run comes one interval after you save. Each run uses credits like any other." },
					{ term: "The fastest allowed", text: "set by the platform or your organization. A schedule saved before a limit was tightened runs at the limit. Runs you start yourself aren't limited." },
					{ term: "The last scheduled run didn't start", text: "the reason follows, such as too few credits. Nothing was charged, and it tries again at the next interval." },
				],
			},
			{
				title: "Run history",
				items: [
					{ term: "Scheduled run", text: "a run the schedule started." },
					{ term: "Prompt version", text: "the version that run sent. It can differ from the one the test uses now." },
					{ term: "Drift re-test", text: "a run started from an alert, to test a model that costs less or has changed." },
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
					{ term: "Limited evidence", text: "fewer than 20 examples. Add more before a decision that matters. An approval made on them says so." },
				],
			},
			{
				title: "Comparing, cost and speed",
				items: [
					{ term: "Compare against", text: "shows the others as a difference from the model you choose. +2 pp means 2 percentage points better. It changes only what you see here." },
					{ term: "Cost per passed case", text: "what the model's answers cost, shared over the ones that passed. An answer passes when the call worked and no score is under the project's pass mark, 65% unless someone set another. A cheap model that often fails can cost more than it looks." },
					{ term: "Must-haves", text: "the limits this run was started with. Models over one are marked, and you can show only those that meet them." },
					{ term: "Current model", text: "the one approved for this scenario now. The others are compared with it unless you choose another." },
					{ term: "Columns", text: "shows or hides run cost, failed answers and extra scores." },
					{ term: "Failed answers", text: "how many calls ended in an error or gave an answer that couldn't be scored. Open them under Records." },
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
				title: "Decision",
				items: [
					{ term: "Decision panel", text: "on top: the leading model, its score and the next step. Once a model is approved, its watch and record are under the results, in Decision details." },
					{ term: "Awaiting approval", text: "takes the place of the decision panel. It shows must-haves, evidence, cost and risks, with the buttons to approve, request changes or reject." },
					{ term: "Highest score", text: "the best quality in this run." },
					{ term: "Lowest cost", text: "the cheapest total run." },
					{ term: "Best value", text: "the most quality for each dollar." },
					{ term: "Choose this model, or Submit for approval", text: "makes it the approved model, or sends it to an approver when your organization requires approvals. Only the models best on score, cost or value have the button. The approved model is the one watched for changes." },
				],
			},
			{
				title: "Records",
				items: [{ text: "Open Records to read each input with every model's answer. Low scores shows the weakest first, which is the quickest way to see how a model fails." }],
			},
		],
	},
} satisfies Record<string, HelpTopic>;

import type { HelpTopic } from "../types";

export const workspaceTopics = {
	collections: {
		title: "Model Collections",
		subtitle: "Short lists of models you reuse.",
		purpose: "A collection is a saved list of models, such as Approved for customer data. Start a benchmark from one instead of picking the same models each time.",
		sections: [
			{
				title: "Making one",
				steps: ["Open the Model Registry and choose Select models.", "Tick the models you want.", "Choose Save to collection, then pick a collection or name a new one."],
			},
			{
				title: "Collection settings",
				items: [
					{ term: "Name", text: "what the list is for." },
					{ term: "Description", text: "optional. Say why these models are on it." },
					{ term: "Sharing", text: "Team shows it to one team, Organization to everyone, Private only to you." },
					{ term: "Delete collection", text: "removes the list only. Its models stay in the registry. Type the name to confirm." },
				],
			},
			{
				title: "How to read it",
				items: [
					{ term: "Not linked to the benchmark catalog", text: "a benchmark can't run these models yet." },
					{ term: "Owner and team filters", text: "narrow the list on the left. Reset them if a collection seems to be missing." },
				],
			},
		],
	},
	registry: {
		title: "Model Registry",
		subtitle: "Find models by what they do, cost and score.",
		purpose: "Every model you can compare or benchmark is listed here. Filter to the ones that fit, open one for details, or save several to a collection.",
		sections: [
			{
				title: "Filters",
				items: [
					{ term: "Category and task", text: "what you want the model to do. The number is how many models match." },
					{ term: "Model creator", text: "who made the model, not who hosts it." },
					{ term: "Context window", text: "the most text the model can take in at once, in tokens. A token is about three quarters of an English word." },
					{ term: "Price", text: "US dollars for 1 million tokens. Slide right to allow dearer models; the right end means no limit." },
					{ term: "Compliance", text: "shows only models listed as meeting HIPAA, GDPR or SOC 2." },
					{ term: "Multi-host only", text: "models two or more providers serve, so one outage doesn't stop you." },
					{ term: "Min uptime", text: "keeps models with at least one host at or above this. It covers 30 minutes, so a brief outage can hide a good model." },
					{ term: "Leaderboard scores", text: "a minimum score. Models with no published score are left out." },
					{ term: "Approved by my organization only", text: "on by default when your admins limit models. Untick it to see the rest, marked as not allowed." },
				],
			},
			{
				title: "How to read a model",
				items: [
					{ term: "Input and output price", text: "what you send, and what the model writes. Output usually costs more." },
					{ term: "Host range", text: "the lowest and highest price among its hosts." },
					{ term: "MMLU", text: "a public general-knowledge test, out of 100%. HumanEval is the same for writing code. Neither says how a model does on your task; compare or benchmark to find out." },
					{ term: "A dash", text: "nothing published. It doesn't mean zero." },
				],
			},
		],
	},
	"registry-model": {
		title: "Model details",
		subtitle: "Price, limits, hosts and scores for one model.",
		purpose: "Check whether a model suits your use before you test it: what it reads and writes, what it costs, who serves it and which rules it meets.",
		sections: [
			{
				title: "Try this model",
				items: [{ text: "Sends one prompt to this model for 1 credit. If the run fails, the credit is refunded. To judge it against others, use a comparison." }],
			},
			{
				title: "How to read it",
				items: [
					{ term: "Knowledge cutoff", text: "the model knows little about events after this date unless you supply them." },
					{ term: "Max output", text: "the longest answer it can write, in tokens." },
					{ term: "Moderated", text: "the host may block some prompts or answers." },
					{ term: "Cache read and write", text: "prices for reusing the start of a prompt, if the host offers it." },
					{ term: "Median TTFT", text: "the usual wait before the first word appears, in seconds. It matters most in chat." },
					{ term: "Output speed", text: "tokens written each second after that." },
					{ term: "Uptime", text: "the share of requests the host answered in the 30 minutes before our last catalog refresh. It is a snapshot, not a long-term record. A dash means it isn't reported." },
					{ term: "Quantization", text: "how much the host has compressed the model. Lower numbers, such as int4, can cost some quality." },
					{ term: "Compliance", text: "what the provider states. Check the terms yourself before sending regulated data." },
				],
			},
		],
	},
	"example-compare": {
		title: "Example comparison",
		subtitle: "What a finished comparison looks like.",
		purpose: "One prompt and the answers several models gave, saved so you can see how a comparison reads before you run your own.",
		sections: [
			{
				title: "How to read it",
				items: [
					{ term: "Prompt and context", text: "what every model was sent." },
					{ term: "Answers", text: "one for each model. Look for what is right, what is missing and the tone." },
					{ term: "Sample output", text: "made-up answers. No model was called, so don't choose a model from them." },
				],
			},
			{ title: "To run your own", items: [{ text: "Open a project, choose Compare models, then Examples. You can edit the example's prompt before you run it." }] },
		],
	},
	"example-benchmark": {
		title: "Example benchmark",
		subtitle: "What scored results look like.",
		purpose: "A saved benchmark that shows test cases, expected answers and how each model's answer was scored.",
		sections: [
			{
				title: "How to read it",
				items: [
					{ term: "Expected output", text: "the answer a model should give." },
					{ term: "Marked words", text: "parts of the expected answer the model's answer doesn't have." },
					{ term: "Scores", text: "the number each check gave that answer." },
					{ term: "Sample output", text: "made-up answers. No model was called, so don't choose a model from them." },
				],
			},
			{ title: "To run your own", items: [{ text: "Open a project, go to Benchmarks and start a new one with your own dataset." }] },
		],
	},
	planning: {
		title: "Portfolio planning",
		subtitle: "What your approved models would cost in production.",
		purpose: "Each project's workload plan is multiplied by its approved models' prices, to estimate cost before the bill arrives. These are forecasts: WiseStack does not see your production traffic.",
		sections: [
			{
				title: "How to read the totals",
				items: [
					{ term: "Estimated production cost", text: "every project with an estimate, added up, for a month and a year." },
					{ term: "Range", text: "the cost at the low and high request volumes, for projects that gave them." },
					{ term: "On starting numbers", text: "projects still using the placeholder volume or token counts. Treat their cost as a placeholder too." },
					{ term: "Benchmark run cost", text: "what providers charged for the approved models' own test runs." },
					{ term: "WiseStack credits", text: "your balance for using WiseStack. It is separate from provider costs." },
				],
			},
			{
				title: "How to read a project",
				items: [
					{ term: "No estimate", text: "the reason is beside it: no approved model, no workload plan or no known price." },
					{ term: "Cheaper models", text: "cost less and have the same or a higher published score. Compare one on your own data before you switch." },
					{ term: "Several approved models", text: "requests are split evenly between them." },
				],
			},
			{
				title: "Cost guardrails",
				note: "A guardrail warns. It never blocks a run. Choosing a model over the limit needs a written reason, which is kept in the audit log.",
				items: [
					{ term: "Scope", text: "who it covers. A project's own limit wins over its team's, and a team's over the organization's." },
					{ term: "Max projected monthly USD", text: "the most a model may cost in a month at the planned volume. For example 500." },
					{ term: "Max per request USD", text: "the most one request may cost. These are small numbers: 0.002 is a fifth of a cent." },
				],
			},
		],
	},
	spend: {
		title: "Credit spend",
		subtitle: "Where the credits went.",
		purpose: "See which people, projects, runs and models used your organization's credits. Refunds for cancelled and failed runs are already taken off.",
		sections: [
			{
				title: "Choosing what to see",
				items: [
					{ term: "Period", text: "the number of days up to today. The previous period is the same length, just before it." },
					{ term: "Activity", text: "Benchmark, Quick Compare, Prompt test or Golden synthesis (writing datasets with a model)." },
				],
			},
			{
				title: "How to read it",
				items: [
					{ term: "Spent in this period", text: "credits used, after refunds." },
					{ term: "Credits added", text: "purchases, plan allowances and credits given by support." },
					{ term: "Largest runs", text: "the quickest place to look when spend jumps." },
					{ term: "By model", text: "how the credits divide between the models that ran." },
				],
			},
			{ title: "Good to know", items: [{ text: "What you see depends on your role. People who can view billing see the whole organization; others see their own spend." }] },
		],
	},
	teams: {
		title: "Teams",
		subtitle: "Who works together, and on which projects.",
		purpose: "A team shares projects, datasets and collections. Put people in the team whose work they need to see.",
		sections: [
			{
				title: "What to enter",
				items: [
					{ term: "Name", text: "the group's everyday name, such as Support Engineering." },
					{ term: "Description", text: "optional. What the team looks after." },
				],
			},
			{
				title: "Adding someone",
				items: [
					{ text: "Only people already in the organization can be added. Invite others from Members first." },
					{ term: "Team admin", text: "manages the team's projects and datasets, and runs benchmarks." },
					{ term: "Team member", text: "creates and runs work in the team." },
				],
			},
			{ title: "Good to know", items: [{ text: "Switch teams at the top of the page to see another team's projects." }] },
		],
	},
	members: {
		title: "Members",
		subtitle: "Who is in the organization, and what they can do.",
		purpose: "Invite people, choose their role and remove access when they leave. Only organization admins can make changes.",
		sections: [
			{
				title: "Inviting someone",
				items: [
					{ term: "Email address", text: "their work address. The invite works for 7 days, and you can send it again." },
					{ term: "Role", text: "start with the least they need. You can change it at any time." },
					{ term: "Team", text: "asked for only with a team role. They get access to that team and no other." },
				],
			},
			{
				title: "Roles",
				items: [
					{ term: "Org admin", text: "manages people, teams, billing, settings and API keys." },
					{ term: "Org member", text: "browses models, and creates teams and projects." },
					{ term: "Team admin", text: "manages one team's projects and datasets, and runs benchmarks." },
					{ term: "Team member", text: "creates and runs work in one team." },
					{ term: "Viewer", text: "reads dashboards, reports and audit logs, and changes nothing." },
				],
			},
			{
				title: "Other actions",
				items: [
					{ term: "Reset password", text: "email a link so they choose their own, or set one yourself and tell them another way. The email never holds the password." },
					{ term: "Remove", text: "ends their access to this organization straight away. The last org admin can't be removed." },
					{ term: "Revoke", text: "cancels an invite that hasn't been accepted." },
				],
			},
		],
	},
} satisfies Record<string, HelpTopic>;

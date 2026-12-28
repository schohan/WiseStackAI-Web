import type { HelpTopic } from "../types";

export const adminTopics = {
	"admin-tenants": {
		title: "Tenants",
		subtitle: "Every organization on the platform.",
		purpose: "Find an organization, create one, or work inside it to help a customer.",
		sections: [
			{
				title: "Create new tenant",
				items: [
					{ term: "Org name", text: "the customer's name as they write it." },
					{ term: "Slug", text: "a short, unique code: lowercase letters, numbers and hyphens, such as acme-corp." },
					{ term: "Plan", text: "sets the project limit. You can change it later." },
					{ term: "Org Admin email", text: "gets an invite to finish setup. If they already have an account, they are added as the owner at once." },
				],
			},
			{
				title: "How to read the list",
				items: [
					{ term: "Status", text: "members of a suspended organization can't use it. Its data is kept." },
					{ term: "Billing", text: "a dash means no billing account exists, so plans and credits can't change until you create one on the tenant's page." },
					{ term: "Assume", text: "opens the app as that organization. What you change there is real. Choose Clear at the top of the page to stop." },
				],
			},
		],
	},
	"admin-tenant": {
		title: "Tenant details",
		subtitle: "One organization's account, billing and controls.",
		purpose: "Check an organization's health, adjust its credits, or change its limits and features.",
		sections: [
			{
				title: "Actions",
				items: [
					{ term: "Suspend", text: "blocks members and pauses scheduled checks. Nothing is deleted, and Activate reverses it." },
					{ term: "Assume organization", text: "opens the app as this organization. What you change there is real." },
					{ term: "View logs", text: "opens Logs, filtered to this organization." },
				],
			},
			{
				title: "Billing",
				items: [
					{ term: "Adjust credits", text: "add, subtract or set the balance. You can't take it below 0. Refunding a payment takes its credits back by itself. The reason is required and is saved in the audit log." },
					{ term: "Limits and usage", text: "what the plan allows and what is used." },
					{ term: "Purchase history", text: "payments, plan changes and credit adjustments. A pending or failed payment added nothing." },
				],
			},
			{
				title: "Operations",
				note: "Each setting follows the plan or platform default until you choose Override.",
				items: [
					{ term: "Audit log retention", text: "in weeks. Older entries are deleted." },
					{ term: "Uploaded case files", text: "keep until deleted, or delete after a number of days. Benchmarks can't read a file once it is gone." },
					{ term: "Legal hold", text: "stops all audit log deletion, whatever the retention says. Give the matter's reference as the reason." },
					{ term: "API rate limit / minute", text: "requests allowed each minute. Requests above it are refused until the next minute." },
					{ term: "Maintenance window", text: "a cron expression. 0 2 * * 0 means 02:00 every Sunday." },
				],
			},
			{
				title: "Feature flags",
				items: [
					{ term: "Override", text: "forces a feature on or off for this organization only." },
					{ text: "Saving a selected list on Feature Flags that includes this organization clears a force-off made here." },
				],
			},
		],
	},
	"admin-features": {
		title: "Feature flags",
		subtitle: "Who gets each feature.",
		purpose: "Release a feature to a few organizations first, then to everyone.",
		sections: [
			{
				title: "Choices",
				items: [
					{ term: "Plan feature", text: "comes with plans, and is on for every plan by default." },
					{ term: "Release feature", text: "new, and off for everyone until you turn it on." },
					{ term: "Selected tenants", text: "on only for the organizations you add. With none added, it stays off." },
					{ term: "All tenants", text: "on for every organization, whatever its plan." },
					{ term: "Off", text: "off for everyone, including people using it now." },
				],
			},
			{
				title: "Good to know",
				items: [
					{ text: "Nothing changes until you choose Save on that feature." },
					{ text: "Superadmins see what the organization sees, so assume one to check the result." },
				],
			},
		],
	},
	"admin-registry-sources": {
		title: "Model sources",
		subtitle: "Where models come from, and how we call them.",
		purpose: "A source is a connection to a provider. It brings in the provider's models and prices, and its key is used to run them.",
		sections: [
			{
				title: "Adding one",
				steps: [
					"Choose Add provider source and pick a provider, or set up a custom endpoint.",
					"Enter its API key and save. It starts inactive.",
					"Test the connection. It should find at least one model.",
					"Activate it, then sync to bring its models into the review queue.",
				],
			},
			{
				title: "Fields",
				items: [
					{ term: "API key", text: "from the provider's own console. It is stored encrypted and never shown again; leave it blank when editing to keep it." },
					{ term: "Adapter", text: "the style of API the endpoint speaks. Custom endpoints only." },
					{ term: "API base URL", text: "the start of the address, up to the version, such as https://api.example.com/v1." },
					{ term: "Catalog provider slug", text: "links the source to a provider in our catalog. It must match exactly." },
					{ term: "Source slug", text: "a unique code for this source." },
					{ term: "Models URL", text: "only if the provider lists its models at an unusual address." },
					{ term: "Include model creators", text: "OpenRouter only. Comma-separated keys such as anthropic, openai. Blank brings in every creator." },
				],
			},
			{
				title: "Import JSON",
				items: [{ text: "Adds several sources at once. Preview shows each change before you apply it. Keys are never in the file, so add them afterwards." }],
			},
		],
	},
	"admin-registry-review": {
		title: "Review queue",
		subtitle: "New and changed models, before customers see them.",
		purpose: "Synced models wait here. Promote one to put it in the live catalog, where customers can pick it.",
		sections: [
			{
				title: "Review status",
				items: [
					{ term: "New models", text: "not in the live catalog yet." },
					{ term: "Updates to live models", text: "the source changed something, such as the price. Customers see the old value until you promote it." },
					{ term: "Blocked", text: "can't be promoted. The reason is on the row." },
				],
			},
			{
				title: "Promoting",
				items: [
					{ term: "Review and promote", text: "shows every field that will be created or changed. Check price and context window first: they drive cost estimates." },
					{ term: "Preview bulk promotion", text: "covers every model that matches your current filters, not only this page. Read the counts before you confirm." },
				],
			},
			{
				title: "Filters",
				items: [
					{ term: "Fetched from, Fetched to", text: "when the source last sent the model." },
					{ term: "Capabilities", text: "a model has to have all the ones you choose." },
				],
			},
		],
	},
	"admin-registry-live": {
		title: "Live catalog",
		subtitle: "The models customers can pick.",
		purpose: "Browse what is live, grouped by provider, and take a model out if it shouldn't be offered.",
		sections: [
			{
				title: "How to read it",
				items: [
					{ term: "Inference ID", text: "the exact name used to call the model." },
					{ term: "Context", text: "the most text it takes in at once, in tokens." },
					{ term: "Capability counts", text: "can add up to more than the total, because one model can have several." },
				],
			},
			{
				title: "Demote",
				items: [{ text: "Removes the model from the live catalog at once, so nobody can start a run with it. The staged copy stays, and you can promote it again." }],
			},
		],
	},
	"admin-registry-scoring": {
		title: "How model scoring works",
		subtitle: "How category rankings are worked out.",
		purpose: "WiseStack compares models within each capability category. It scales five inputs from 0 to 1, multiplies each by its weight, then multiplies the sum by 100.",
		sections: [
			{
				title: "Weights",
				note: "How much each input counts. They must add up to 1.",
				items: [
					{ term: "Leaderboard scores", text: "each category benchmark becomes a percentile within the category, then they are averaged, so benchmarks on different scales mix fairly." },
					{ term: "General performance", text: "the Artificial Analysis Intelligence Index, as a percentile. It is never also counted as a category benchmark." },
					{ term: "Cost", text: "cheaper earns more. Free models get the best cost." },
					{ term: "Context window", text: "larger earns more. Like cost, it uses a log scale clipped at the 5th and 95th percentile, so one extreme model doesn't squash the rest." },
					{ term: "Recency", text: "newer earns more." },
				],
			},
			{
				title: "Other settings",
				items: [
					{ term: "Top N", text: "from 1 to 50. The default size of a ranked shortlist." },
					{ term: "Recency half-life (days)", text: "after this many days a model's recency points halve. A shorter time favors new models more." },
					{ term: "Manual boost", text: "0 to 100 points added to a model's score. 100 puts it above any model without a boost, so use it sparingly." },
					{ term: "Save, then recalculate", text: "Save weights changes no ranking. Recalculate scores applies them." },
				],
			},
			{
				title: "Reading the table",
				items: [
					{ term: "Computed and Final", text: "the model's best category score, before and after the boost. Final can be above 100." },
					{ term: "Rank", text: "its place in the selected category. Sorting changes only the order shown." },
					{ term: "Data", text: "how much quality data the model has. A model with none counts as the 25th percentile, so it can't outrank measured ones on price alone. A missing price or context window takes the category's median." },
					{ term: "Quick Compare results", text: "when customers pick a winner in a live comparison, it gains points in that category and the others lose some, up to 10 either way." },
				],
			},
			{
				title: "Where rankings are used",
				items: [{ text: "They suggest models for comparisons, example shortlists and the model-finder API. Comparison and benchmark results come from running the models, not from these scores." }],
			},
		],
	},
	"admin-jobs": {
		title: "Jobs",
		subtitle: "Scheduled work for the platform.",
		purpose: "A registry refresh job syncs models and prices from the sources you pick. Set when it runs, or run it now.",
		sections: [
			{
				title: "What to enter",
				items: [
					{ term: "Name", text: "what it refreshes, such as Daily OpenRouter." },
					{ term: "Cadence", text: "hourly, daily or weekly." },
					{ term: "Hour and minute", text: "in UTC, not your local time. Hour is 0 to 23." },
					{ term: "Provider sources", text: "one or more. An inactive source is marked." },
					{ term: "Enabled", text: "untick to keep the job without running it on schedule." },
				],
			},
			{
				title: "How to read it",
				items: [
					{ term: "Next run", text: "if this is in the past, the scheduler may be down. Check Ops." },
					{ term: "Red text under a name", text: "the last run's error. A 401 means the source's API key was refused." },
					{ term: "Trigger", text: "whether the schedule or a person started the run." },
				],
			},
			{ title: "After a refresh", items: [{ text: "New and changed models wait in the registry's review queue until you promote them." }] },
		],
	},
	"admin-examples": {
		title: "Examples",
		subtitle: "The worked examples customers can open.",
		purpose: "Every organization sees these examples when starting a comparison or benchmark. Check that they read well, and regenerate any that don't.",
		sections: [
			{
				title: "Actions",
				items: [
					{ term: "Fill missing", text: "starts only the ones with no result." },
					{ term: "Regenerate", text: "runs one again and replaces its result." },
					{ term: "Clear all", text: "removes every result. Customers see no examples until they are generated again." },
				],
			},
			{
				title: "How to read it",
				items: [
					{ term: "Missing and failed", text: "filled in automatically after a registry refresh, and failed ones are retried every 6 hours." },
					{ term: "Sample output", text: "made in mock mode, so no model was called." },
				],
			},
		],
	},
	"admin-audit": {
		title: "Tenant audit",
		subtitle: "Who did what, and when.",
		purpose: "Look up actions across organizations, for customer questions and compliance checks.",
		sections: [
			{
				title: "Filters",
				items: [
					{ term: "Tenant", text: "one organization, or all of them." },
					{ term: "From and To", text: "whole days. Choose Apply to use them." },
				],
			},
			{
				title: "How to read it",
				items: [
					{ term: "Actor", text: "the person, or the part of the system, that did it." },
					{ term: "Action", text: "what was done, written as thing.action, such as model.score_boost." },
					{ term: "Now", text: "the thing's status today, which can differ from when it was logged." },
					{ term: "Before and After", text: "open an entry to see exactly what changed." },
				],
			},
			{ title: "Nothing found?", items: [{ text: "Entries older than the organization's retention period have been deleted." }] },
		],
	},
	"admin-logs": {
		title: "Logs",
		subtitle: "What a customer did, and what went wrong.",
		purpose: "Search the log files the web, worker and scheduler processes keep. Open a request to follow it from start to finish, with the jobs it started.",
		sections: [
			{
				title: "Finding a problem",
				steps: [
					"If the customer has an ID from the error page, paste it in Request or job ID.",
					"If not, choose the time and the organization, then show only problems.",
					"Open the request. The timeline shows each step and marks the one that failed.",
				],
			},
			{
				title: "Filters",
				items: [
					{ term: "Organization and User", text: "a name, an email or an ID." },
					{ term: "Text in any log line", text: "matches the message and the fields under it." },
					{ term: "Hide views and reads", text: "leaves only requests that changed something." },
				],
			},
			{
				title: "How to read it",
				items: [
					{ term: "Requests", text: "one row for each request, with its jobs. All lines shows every line written." },
					{ term: "Took", text: "from arrival to answer. A job it started can go on for longer." },
					{ term: "Process", text: "web answers pages, worker runs jobs, scheduler starts timed work." },
				],
			},
			{ title: "Nothing found?", items: [{ text: "Old files are deleted as new ones fill up. When logs go to an outside service, look there instead." }] },
		],
	},
	"admin-ops": {
		title: "Platform ops",
		subtitle: "What is running, waiting or stuck.",
		purpose: "Check that workers keep up, and open a run to see why it failed, cancel it or start it again.",
		sections: [
			{
				title: "Workers",
				items: [
					{ term: "Queued", text: "jobs waiting. A number that keeps growing means the workers can't keep up." },
					{ term: "Oldest queued", text: "over 5 minutes usually means no worker is running." },
					{ term: "Lapsed leases", text: "a worker stopped partway through a job. Another picks it up on its own." },
					{ term: "Failed, last 24 h", text: "open the job queue and read Last error to see why." },
				],
			},
			{
				title: "Tabs",
				items: [
					{ term: "Eval runs", text: "benchmark runs, for every organization." },
					{ term: "Synthesis", text: "datasets being written by a model." },
					{ term: "Quick Compare", text: "comparisons." },
					{ term: "Job queue", text: "the jobs behind all of these. Finished ones are kept for 7 days." },
				],
			},
			{
				title: "Columns",
				items: [
					{ term: "Attempts", text: "how many tries have been used, out of the most allowed." },
					{ term: "Worker", text: "the process that has the job. A dash means none does." },
					{ term: "Credits", text: "what the customer was charged." },
				],
			},
			{
				title: "Acting on a run",
				items: [
					{ term: "Cancel job", text: "stops it at the next model call." },
					{ term: "Start new run", text: "runs the same benchmark again for that customer." },
				],
			},
		],
	},
	"admin-spend": {
		title: "Platform spend",
		subtitle: "What customers used, and what providers charged us.",
		purpose: "Compare two separate meters for the last 30 days: the credits organizations spent, and the dollars providers charged WiseStack.",
		sections: [
			{
				title: "How to read it",
				items: [
					{ term: "Organizations", text: "credits spent. Select one for its full report." },
					{ term: "Providers", text: "US dollars charged, with the calls that reported a cost." },
					{ term: "Refunds", text: "giving credits back to a customer doesn't lower what the provider charged." },
					{ term: "Partial history", text: "comparisons and prompt tests count only from when tracking began." },
				],
			},
		],
	},
	"admin-discovery-categories": {
		title: "Discovery categories",
		subtitle: "The task filters customers use to find models.",
		purpose: "Each category holds tasks, and each task has rules that decide which models match. They appear in the Model Registry and wherever models are picked.",
		sections: [
			{
				title: "What to enter",
				items: [
					{ term: "Category name", text: "short and in customers' words, such as Documents." },
					{ term: "Description", text: "one line, shown when the category is chosen." },
					{ term: "Task name", text: "what the model will do, such as Read scanned forms." },
					{ term: "Published", text: "customers see only published categories. Unpublish one before you remove it." },
				],
			},
			{
				title: "Rules",
				items: [
					{ text: "A model has to have every capability in a rule." },
					{ text: "With several rules, matching any one of them is enough." },
				],
			},
			{
				title: "Before you save",
				items: [{ text: "Choose Preview matches. It lists which models each category would gain and lose. A task that matches none leaves customers with an empty list." }],
			},
		],
	},
	"admin-platform-models": {
		title: "Default models",
		subtitle: "The models used to write test cases.",
		purpose: "These models draft cases and generate datasets for every organization, one for each kind of input. An organization's own choice in AI defaults wins over them.",
		sections: [
			{
				title: "Choosing one",
				items: [
					{ text: "Type at least 2 letters of its name. Only models your provider connections can call are listed." },
					{ text: "Pick a careful model over a cheap one. Customers score other models against what it writes." },
				],
			},
			{
				title: "How to read it",
				items: [
					{ term: "Inference mode: mock", text: "no model is called. Output everywhere is sample text." },
					{ term: "Not used yet", text: "no feature uses this kind of input yet." },
					{ term: "No model available", text: "drafting fails for this input. Add and activate a source in the Model Registry." },
				],
			},
		],
	},
	"admin-run-limits": {
		title: "Run limits",
		subtitle: "The fastest that scheduled work may repeat.",
		purpose: "Set the ceiling for every organization. An org admin can choose a slower limit for their own organization, never a faster one.",
		sections: [
			{
				title: "What each one covers",
				items: [
					{ term: "Comparison watches", text: "paid answer checks on a chosen model. Every day until you change it." },
					{ term: "Benchmarks", text: "scheduled runs, and automatic quality re-checks of approved models. Every week until you change it." },
				],
			},
			{
				title: "When you change one",
				items: [
					{ text: "Choose from every 15 minutes to every 30 days. Org admins and members are then offered that and anything slower, so nobody sees hourly choices while the limit is every day." },
					{ text: "Short intervals add up: a 1-credit check every 15 minutes uses about 2,880 credits a month." },
					{ text: "It applies from the next scheduler pass, a few minutes later, to schedules already saved as well as new ones." },
					{ text: "Nobody's choice is rewritten. A schedule that is now too fast runs at the limit and says so; loosen the limit and it speeds up again." },
					{ text: "Checks and runs started by hand aren't limited." },
				],
			},
		],
	},
	"admin-provenance": {
		title: "Model provenance",
		subtitle: "Where each model's data came from.",
		purpose: "Use this when a price or capability looks wrong: find the model, see which source supplied each field and when it was last refreshed.",
		sections: [
			{
				title: "How to read a source",
				items: [
					{ term: "Owns", text: "models whose main record comes from this source." },
					{ term: "Alias only", text: "models it can serve while another source supplies the main record." },
					{ term: "AA matches", text: "models matched to Artificial Analysis, which supplies published scores." },
				],
			},
			{
				title: "How to read a model",
				items: [
					{ term: "Data quality", text: "Complete, Partial or Unverified: how much of the record its sources have confirmed." },
					{ term: "Last refresh", text: "what the latest sync did to it, and when. Not updated means the sync left it as it was." },
					{ term: "Promoted", text: "Yes means it is in the live catalog." },
					{ text: "Select a model to see the source of each field." },
				],
			},
			{ title: "Good to know", items: [{ text: "Filters change only the table. The charts always cover the whole catalog." }] },
		],
	},
	"admin-api-console": {
		title: "API console",
		subtitle: "Send real requests to this app's API.",
		purpose: "Look up an operation and try it. Requests run against this environment for real, so a POST, PUT or DELETE changes data.",
		sections: [
			{
				title: "What to enter",
				items: [
					{ term: "Address fields", text: "one for each blank in the path, such as orgId. Copy organization IDs from the tenant's page." },
					{ term: "Query parameters", text: "joined with &, such as limit=20&offset=0." },
					{ term: "Request headers", text: "optional, as JSON. With an Authorization header, your own sign-in isn't sent, so you can test an API key." },
					{ term: "Request body", text: "JSON for most operations. Choose Multipart form to send a file." },
				],
			},
			{
				title: "How to read the answer",
				items: [
					{ term: "200 to 299", text: "it worked." },
					{ term: "400", text: "something you sent isn't valid. The body says what." },
					{ term: "401 or 403", text: "not signed in, or not allowed." },
					{ term: "404", text: "no such thing, or it belongs to another organization." },
				],
			},
		],
	},
} satisfies Record<string, HelpTopic>;

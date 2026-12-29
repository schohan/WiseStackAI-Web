import type { HelpTopic } from "../types";

export const projectTopics = {
	dashboard: {
		title: "Dashboard",
		subtitle: "Where to pick up your work.",
		purpose: "The dashboard shows what waits on you across your team's projects, then your recent projects and activity.",
		sections: [
			{
				title: "How to read it",
				items: [
					{ term: "Needs you", text: "things only a person can move on, such as answers to compare, results to review or an alert to settle. Open one to go straight to it." },
					{ term: "Recent projects", text: "the projects changed most recently, each with its status." },
					{ term: "Watched model choices", text: "models you chose in a comparison that are checked for changes." },
					{ term: "Recent activity", text: "your own notifications. Choose which ones you get in Settings, under Profile." },
					{ term: "Plan usage", text: "how much of your plan's limits the organization has used. Credits are separate: they pay for runs." },
				],
			},
			{
				title: "Not seeing a project?",
				items: [{ text: "Check the team chosen at the top of the page. A project shared with a team is listed only for that team." }],
			},
		],
	},
	projects: {
		title: "Projects",
		subtitle: "One project for each use of AI.",
		purpose: "A project holds the work for one use of AI in your product, such as support replies: its prompts, comparisons, datasets and watches.",
		sections: [
			{
				title: "How to read a project",
				items: [
					{ term: "Status", text: "where the project stands, from nothing compared yet to a model approved and watched." },
					{ term: "Next step", text: "the link with an arrow takes you to what the project needs next." },
					{ term: "Approved", text: "the model your organization signed off for this project." },
					{ term: "Owner", text: "the person who gets its decisions, alerts and approval requests." },
				],
			},
			{
				title: "Finding one",
				items: [
					{ term: "Show projects", text: "switch between active projects, those that need attention and archived ones. Only views that hold something are offered." },
					{ term: "Search", text: "appears once the list is long enough to need it." },
				],
			},
		],
	},
	"project-new": {
		title: "Create a project",
		subtitle: "Name it and choose who can see it.",
		purpose: "Make one project for each use of AI, so its prompts, costs and approved model stay together.",
		sections: [
			{
				title: "What to enter",
				items: [
					{ term: "Title", text: "what the AI does, in a few words. For example: Customer support assistant." },
					{ term: "Description", text: "who uses it and what a good answer looks like. Optional, and shown under the title." },
				],
			},
			{
				title: "Sharing",
				items: [
					{ term: "Team", text: "members of the team chosen at the top of the page." },
					{ term: "Organization", text: "everyone in the organization." },
					{ term: "Private", text: "only you. Choose this to try something out." },
				],
			},
			{
				title: "Good to know",
				items: [{ text: "Your plan sets how many projects you can have. Credits don't raise that limit." }],
			},
		],
	},
	"project-overview": {
		title: "Model Comparison",
		subtitle: "Compare models, test the best ones, choose one.",
		purpose: "This list holds every comparison and dataset test in the project, and the stage each has reached.",
		sections: [
			{
				title: "Stages",
				items: [
					{ term: "Comparing", text: "the answers are in. Read them, vote, then keep finalists or choose a model." },
					{ term: "Finalists chosen", text: "a few models are kept for a closer look, and no model is chosen yet." },
					{ term: "Tested", text: "models were scored on a dataset. Review the results and choose one." },
					{ term: "Awaiting approval, Changes requested", text: "shown when your organization requires approvals. An approver reviews the model, or has sent it back with a note." },
					{ term: "Approved", text: "the project uses this model. You can still compare again." },
					{ term: "Setup started", text: "a dataset test was saved before it ran. Nothing was charged." },
				],
			},
			{
				title: "Two ways to start",
				items: [
					{ term: "Compare models", text: "one prompt, and you judge the answers. Fast, and you can test the finalists on a dataset afterwards." },
					{ term: "Start with a dataset", text: "many test cases with expected answers, scored for you. Use it when you already have test cases." },
				],
			},
			{
				title: "Finding and tidying up",
				items: [
					{ term: "Filters", text: "only those that match something are shown." },
					{ term: "Approved models and decision history", text: "at the bottom of the page. Open it to see what was approved, by whom and why." },
					{ term: "Archive", text: "in the menu (⋯). Hides an item and keeps it." },
					{ term: "Delete", text: "removes an item and its results for good." },
				],
			},
			{
				title: "If this is a new project",
				items: [{ text: "With nothing in the list yet, this page opens the form to start a comparison. It works the same as Compare models." }],
			},
		],
	},
	"compare-new": {
		title: "Compare models",
		subtitle: "One prompt, several models.",
		purpose: "Send the same prompt to several models and read their answers side by side. Use a prompt like the ones your product will really send.",
		sections: [
			{
				title: "Your prompt",
				items: [
					{ term: "Prompt", text: "all you have to write. Three models are already suggested, so you can run it straight away." },
				],
			},
			{
				title: "Add details",
				items: [
					{ term: "Saved prompt", text: "use one instead of typing. A saved prompt ties the run to that prompt's version, so you know later exactly what was tested." },
					{ term: "Slots", text: "a saved prompt can have blanks such as {{question}}. Enter one realistic example for each." },
					{ term: "Attachments", text: "images or PDF pages. Every model gets the files themselves, so only models that read images are then offered." },
					{ term: "Context", text: "optional. Instructions or reference text to send with the prompt, such as a policy the answer must follow." },
					{ term: "Scenario", text: "what you are testing. It decides which models are suggested; General covers every task." },
					{ term: "Comparison name", text: "optional. Without one, the prompt is used as the title." },
				],
			},
			{
				title: "Must-haves",
				items: [
					{ term: "Set limits", text: "the longest a model may take on average, and the most a request may cost. Suggestions stay under the cost limit. Speed is checked once the models have answered." },
					{ term: "Over a limit", text: "the model still runs and is marked in the results. The limits also apply to dataset tests you start from the comparison." },
				],
			},
			{
				title: "Models",
				items: [
					{ term: "Current model", text: "the one approved for this scenario. It is added so you can see if switching is worth it. Remove it if you don't need it." },
					{ term: "Suggested models", text: "the highest rated in WiseStack's registry for this kind of work, one from another creator, and a cheaper one when a highly rated one exists." },
					{ term: "Change models", text: "opens the full catalog and your collections." },
					{ term: "Filters", text: "narrow by creator, capability, context window or price. A price slider at its right end means no limit." },
					{ term: "Hidden models", text: "models your organization doesn't allow are left out. A note says how many." },
					{ term: "How many", text: "two or more to have something to compare, up to 25. Three to five is usually enough to read properly." },
				],
			},
			{
				title: "Cost",
				items: [
					{ text: "1 credit for each model. The total and your balance are shown beside the run button." },
					{ text: "Monthly cost estimates use the project's workload plan, which you can set in the project's settings." },
				],
			},
		],
	},
	"compare-results": {
		title: "Comparison results",
		subtitle: "Read the answers, vote, then choose.",
		purpose: "Compare the answers in pairs and vote for the better one. Your votes rank the models, and you then choose the one you will use.",
		sections: [
			{
				title: "Voting",
				items: [
					{ term: "A is better, B is better", text: "pick the answer you would rather give your users." },
					{ term: "Tie", text: "both are equally good. Both poor means neither is good enough." },
					{ term: "Blind review", text: "hides the model names until you vote, so a name you know doesn't sway you." },
				],
			},
			{
				title: "How to read the ranking",
				items: [
					{ term: "Cards or Table", text: "cards show part of each answer. The table sorts by any column: select its heading. Sorting doesn't change the rank." },
					{ term: "Preferred", text: "how many times this model's answer won, out of the pairs it was in." },
					{ term: "Dataset score", text: "shown after a dataset test: the model's main score on many cases. Select it for the full results. It is never mixed with the votes." },
					{ term: "Vote score", text: "a rating from the votes. Every model starts at 1,500, and beating a highly rated model earns more. Only the differences between models matter." },
					{ term: "1 prompt, 3 votes", text: "how much the ranking rests on. A dataset test shows its number of cases instead." },
					{ term: "Must-haves", text: "your limits on speed and cost. You can change them here, and show only the models that meet them. A model whose cost or speed wasn't measured doesn't count as meeting them." },
					{ term: "Current model", text: "the one approved for this scenario now. The panel on top says how your choice compares with it." },
					{ term: "Preliminary", text: "fewer than 10 votes so far, not counting ties. The order can still change easily." },
					{ term: "Latency", text: "how long the model took to answer this prompt. One run is a hint, not an average." },
					{ term: "Cost per 1,000 runs", text: "what this prompt and answer would cost at the provider if you ran it 1,000 times." },
					{ term: "Download results (CSV)", text: "in the menu (⋯), for a spreadsheet." },
					{ term: "Didn't answer", text: "the model returned an error. The reason is beside its name." },
				],
			},
			{
				title: "Testing finalists on a dataset",
				items: [
					{ term: "Finalist", text: "tick the models worth a closer look, in Results or Answers. Everyone who can open the comparison sees them, and they stay after a rerun." },
					{ term: "Models to test", text: "your finalists start ticked. Only ticked models run and cost credits." },
					{ term: "The comparison's prompt", text: "goes with every case when it is a saved prompt with a blank, such as {{input}}, and you didn't edit it. Otherwise each case is sent as it is." },
					{ term: "Change scoring", text: "scores, judge, number of cases, answers per case, prompt and limits. The defaults suit a first test." },
					{ term: "See full results", text: "every case and answer, and where you approve a model with these results." },
				],
			},
			{
				title: "Choosing a model",
				items: [
					{ term: "Name", text: "what you will use the model for, such as Support apology emails. Watches and alerts show this name." },
					{ term: "Model", text: "it doesn't have to be the leader. A cheaper model that is good enough is a fair choice." },
					{ term: "Note", text: "optional. Why you chose it, for whoever asks later." },
				],
			},
			{
				title: "After you choose",
				items: [
					{ term: "Approved from a dataset test", text: "a model approved there shows here as the outcome, even if you never chose one on this page." },
					{ term: "Finalize this choice", text: "makes it the project's approved model, with a written reason of at least 20 characters. Shown when your organization doesn't require approvals." },
					{ term: "Test on a dataset", text: "opens the Dataset test tab, to score the model on many cases for stronger evidence." },
					{ term: "Submit without a dataset test", text: "asks for approval, also with a written reason, when your organization requires approvals. Approvers see it in place of results." },
					{ term: "Watch", text: "tells you when the model's answer changes, or a new model that costs the same or less arrives." },
					{ term: "Edit and rerun", text: "starts a new prompt run with fresh voting. Earlier prompt runs stay under History." },
				],
			},
		],
	},
	prompts: {
		title: "Prompts",
		subtitle: "The prompts this project sends.",
		purpose: "Keep the prompts your product sends here, so comparisons, dataset tests and approvals all name the exact version they tested.",
		sections: [
			{
				title: "How prompts are used",
				items: [
					{ term: "Default", text: "where new comparisons and dataset tests start. Each can still pick another prompt or version." },
					{ term: "Version (v1, v2…)", text: "every change to the text makes a new one, and earlier ones are kept." },
					{ term: "A newer version than the default", text: "saving a change doesn't move the default. Use Make default when you are ready." },
					{ term: "Existing dataset tests", text: "keep the version they were set up with, whatever the default is." },
				],
			},
			{
				title: "Slots",
				items: [{ text: "A slot such as {{question}} marks text that changes each time. You fill it in for a comparison; in a dataset test each case fills it." }],
			},
		],
	},
	"prompt-editor": {
		title: "Edit a prompt",
		subtitle: "Write it once, use it everywhere in the project.",
		purpose: "Write the text your product will send to the model. Everyone who can open the project can use it.",
		sections: [
			{
				title: "What to enter",
				items: [
					{ term: "Name", text: "what the prompt does, such as Support refund policy." },
					{ term: "Prompt", text: "the full text to send, up to 8,000 characters." },
					{ term: "When to use this", text: "optional. A note for teammates. It is never sent to a model." },
				],
			},
			{
				title: "Slots",
				items: [
					{ text: "Put two braces on each side of one word for text that changes each time: {{customer_name}}. Letters, numbers and underscores are safe; spaces are not." },
					{ text: "Without a slot, the prompt is sent as written, and a dataset test sends each case after it." },
				],
			},
			{
				title: "Versions",
				items: [
					{ text: "Changing the text saves a new version. Changing only the name or note does not." },
					{ text: "The project's default stays on its version until someone changes it." },
					{ text: "If someone else saved while you were editing, you can compare the two and keep yours or theirs." },
				],
			},
			{
				title: "Deleting",
				items: [{ text: "A prompt that is a project's default, or that a dataset test sends, can't be deleted. The page lists what still uses it." }],
			},
		],
	},
	"project-watches": {
		title: "Watches",
		subtitle: "Hear when a model changes, or a better one arrives.",
		purpose: "Providers change models, prices and terms. A watch checks the models you chose or approved in this project and alerts you when something moves.",
		sections: [
			{
				title: "The three kinds",
				items: [
					{ term: "Answer", text: "asks the chosen model your prompt again and alerts you when its answer changes. Costs 1 credit for each check." },
					{ term: "New models", text: "tells you when a model that can do the task arrives at the same price or less. Free." },
					{ term: "Model changes", text: "follows an approved model's price, availability, terms and cheaper alternatives. Free." },
				],
			},
			{
				title: "Answer check settings",
				items: [
					{ term: "Baseline", text: "the answer each new one is compared with. It starts as the answer you chose." },
					{ term: "Alert when the answer is less than this % similar", text: "from 50 to 99, normally 85. Similarity compares meaning, so rewording scores high. Lower it if you get alerts for harmless rewording; raise it if exact wording matters." },
					{ term: "Check the answer", text: "how often it runs. Leave it on the organization's schedule or give this watch its own. Only choices within the limit are listed; a watch set faster before the limit changed runs at the limit." },
					{ term: "Accept as new baseline", text: "use when the new answer is fine. Later checks compare with it." },
					{ term: "Check now", text: "runs one paid check at once, without waiting for the schedule. The limit doesn't apply." },
				],
			},
			{
				title: "Schedule",
				note: "These settings apply to every project in the organization, and only an organization admin can change them.",
				items: [
					{ term: "Scan for model changes", text: "every day or every week. Answer checks without a frequency of their own follow it too." },
					{ term: "Smallest saving to alert on", text: "how much cheaper another model must be, in percent, before you hear about it. Normally 15." },
				],
			},
			{
				title: "Settling an alert",
				items: [
					{ term: "Acknowledge", text: "you have seen it and it stays open." },
					{ term: "Dismiss", text: "nothing to do. Give a short reason for the record." },
					{ term: "Test both models", text: "tests the cheaper or newer model against yours on your own cases." },
				],
			},
			{
				title: "Nothing listed?",
				items: [{ text: "Choose a model in a comparison, or get one approved. It then appears here, ready to watch." }],
			},
		],
	},
	"project-settings": {
		title: "Project settings",
		subtitle: "What the project is, its expected volume, and who owns it.",
		purpose: "These settings apply to the whole project. The owner and organization admins can change them; other members can read them.",
		sections: [
			{
				title: "General",
				items: [
					{ term: "Name", text: "what the AI does, in a few words." },
					{ term: "Description", text: "optional. Shown under the project's name." },
				],
			},
			{
				title: "Workload planning",
				note: "Used to estimate monthly cost. It never limits or changes a run.",
				items: [
					{ term: "Requests per month", text: "how often your product will call the model. Starts at 10,000, which is only a placeholder." },
					{ term: "Input tokens per request", text: "the length of what you send: prompt, context and question. A token is about three quarters of an English word." },
					{ term: "Output tokens per request", text: "the length of the answer. Output usually costs more than input." },
					{ term: "Use these token counts", text: "fills in the averages measured in this project's own runs. Better than a guess." },
					{ term: "Request range", text: "optional. A low and a high month, so costs show as a range. The low can't be above your expected number, nor the high below it." },
					{ term: "Advanced", text: "enter requests per day with active days per month instead, name the scenario, or note your assumptions." },
				],
			},
			{
				title: "Already in production?",
				note: "Under Use your real usage, enter totals from your provider's usage page or choose the CSV it exports. The file is read in your browser and never uploaded.",
				items: [
					{ term: "Total requests, input tokens, output tokens", text: "for this project only, over the same period." },
					{ term: "Over how many days", text: "the length of that period. It is scaled to a month." },
					{ term: "Cached input", text: "counted at the full price, so the estimate can be higher than your bill if you use prompt caching." },
				],
			},
			{
				title: "Pass mark",
				items: [
					{ term: "Use the organization's pass mark", text: "the lowest score an answer may have and still pass a dataset test, as set for the whole organization." },
					{ term: "Set one for this project", text: "replaces it here. Go higher where a weak answer does harm. The owner, an organization admin or an admin of the project's team can change it." },
					{ text: "Changing it also changes the cost per passed case and the low scores of tests that already finished. The scores themselves stay as they are." },
				],
			},
			{
				title: "Owner and team",
				items: [
					{ term: "Owner", text: "gets the project's decisions, drift alerts and approval requests." },
					{ term: "Transfer to", text: "any active member who can see the project. After you hand it over, you may no longer be able to rename, archive or delete it." },
				],
			},
			{
				title: "Danger zone",
				items: [
					{ term: "Archive", text: "hides the project and pauses its scheduled checks. Nothing is deleted, and you can restore it." },
					{ term: "Delete", text: "removes it for everyone and can't be undone. Turn off its watches and let runs finish first, then type the project's name to confirm." },
				],
			},
		],
	},
} satisfies Record<string, HelpTopic>;

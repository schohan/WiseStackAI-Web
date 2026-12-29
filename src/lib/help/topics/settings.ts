import type { HelpTopic } from "../types";

export const settingsTopics = {
	"settings-profile": {
		title: "Profile settings",
		subtitle: "Your account and what reaches you.",
		purpose: "These settings are yours alone. They don't change anything for other members.",
		sections: [
			{
				title: "Change password",
				items: [
					{ term: "Current password", text: "the one you sign in with now." },
					{ term: "New password", text: "at least 8 characters. A few unrelated words are easy to remember and hard to guess." },
				],
			},
			{ title: "Appearance", items: [{ text: "System follows your device's light or dark setting. Light and Dark stay fixed." }] },
			{
				title: "Notifications",
				note: "Set separately for each organization you belong to.",
				items: [
					{ term: "In app", text: "shows under the bell at the top of the page." },
					{ term: "Email", text: "a dash means that event is never emailed." },
					{ text: "If you can approve decisions, requests to approve one always arrive, whatever you choose here." },
				],
			},
			{ title: "Delete account", items: [{ text: "Signs you out and ends your access. Records you made are kept for audit." }] },
		],
	},
	"settings-organization": {
		title: "Organization settings",
		subtitle: "Where you belong, and your role there.",
		purpose: "A read-only view of your organizations, teams and roles. Use it to check your access, or to copy an ID for support.",
		sections: [
			{
				title: "How to read it",
				items: [
					{ term: "Current context", text: "the organization and team you are working in now, and your role." },
					{ term: "Organizations & teams", text: "every organization you belong to, with your role in each team." },
					{ term: "Organization ID", text: "the code support or an API call may ask for. It isn't a secret." },
				],
			},
			{ title: "Need more access?", items: [{ text: "Ask an organization admin to change your role on the Members page." }] },
		],
	},
	"settings-model-access": {
		title: "Model access",
		subtitle: "Which models your organization may use.",
		purpose: "Two lists decide which models are offered in comparisons, benchmarks and prompt tests. A model must pass both, and a run with any other model is refused.",
		sections: [
			{
				title: "The two lists",
				items: [
					{ term: "Model creators", text: "who made the model, such as Meta." },
					{ term: "Hosting providers", text: "who runs it and receives your data, such as Amazon Bedrock. A model passes if at least one of its hosts is allowed, and requests go only to those hosts." },
				],
			},
			{
				title: "Setting a list",
				items: [
					{ term: "Block those ticked below", text: "everything else stays allowed, including anything new." },
					{ term: "Allow only those ticked below", text: "stricter. Anything new stays blocked until you tick it." },
					{ term: "Nothing ticked", text: "no restriction, with either choice." },
				],
			},
			{
				title: "Good to know",
				items: [
					{ text: "While a hosting list is set, models with no hosting data are hidden, because their hosts can't be checked." },
					{ text: "Rules for one project, such as HIPAA, are in that project's settings." },
				],
			},
		],
	},
	"settings-ai-defaults": {
		title: "AI defaults",
		subtitle: "Models and limits for writing test cases.",
		purpose: "WiseStack can draft test cases and generate datasets for you. Choose which models do that work and how many credits it may use.",
		sections: [
			{
				title: "Models",
				items: [
					{ text: "Each kind of input has its own model. The platform default works as it is; change it if you need another provider." },
					{ term: "Choose another model", text: "type at least 2 letters of its name. Only models your model access allows are listed." },
					{ term: "Use the platform default", text: "removes your choice." },
				],
			},
			{
				title: "Spending limits",
				items: [
					{ term: "Most credits one generation may use", text: "stops a large job before it starts. At 2 credits a case, 200 allows about 100 cases." },
					{ term: "Monthly budget for generation", text: "optional. Covers drafting and generating for the whole organization. Admins are told at 80%, and new jobs stop once it is used up." },
				],
			},
			{ title: "Good to know", items: [{ text: "These limits don't affect benchmarks or comparisons." }] },
		],
	},
	"settings-credit-limits": {
		title: "How credit limits work",
		subtitle: "Decide how many credits people and projects can use each month.",
		purpose: "Everyone spends from one balance. Limits stop one person or project from using all of it.",
		sections: [
			{
				title: "Kinds of limit",
				items: [
					{ term: "Role", text: "gives each person with that role this much. Someone with several roles gets the highest, and no limit when one of those roles has none." },
					{ term: "Project", text: "is shared by everyone working in the project, admins too." },
					{ term: "Person", text: "replaces what their role gives. It can also be no limit." },
				],
			},
			{
				title: "What counts",
				items: [
					{ text: "Everything that costs credits, from the first of the month, UTC. Credits returned for a failed run come back." },
					{ term: "Scheduled runs and watches", text: "count toward the person who set them up. At the limit they stop, and try again at their next time." },
					{ term: "API keys", text: "count toward the person who created them." },
					{ term: "Organization admins", text: "have no personal limit." },
				],
			},
			{
				title: "At the limit",
				items: [
					{ text: "A run that doesn't fit is refused before it starts, and nothing is charged. People are told in the app at 80% and when a run is stopped; admins are told about projects." },
				],
			},
			{
				title: "Requests",
				items: [
					{ text: "Members ask for more from the message that stopped them, or from the account menu. Organization admins are told in the app and by email." },
					{ term: "Approve", text: "raises that limit until the end of the month. You can give more or less than they asked for." },
					{ term: "The balance ran out", text: "means a higher limit won't help. Buy credits, then mark the request as done." },
				],
			},
		],
	},
	"settings-billing": {
		title: "How billing works",
		subtitle: "Plans set limits; credits pay for runs.",
		purpose: "See your plan and credit balance. Only organization admins can change them.",
		sections: [
			{
				title: "Plans",
				items: [
					{ text: "Set how many projects your organization can create. Free: 1, Starter: 5, Growth: 50, Enterprise: unlimited. Starter and Growth also add credits each month." },
					{ term: "Upgrade", text: "charges the new price at once, adds its credits, and makes today your billing date." },
					{ term: "Switch down or cancel", text: "takes effect when the month you paid for ends. You can change your mind until then. Credits and projects stay." },
				],
			},
			{
				title: "What credits pay for",
				items: [
					{ term: "Benchmark", text: "1 credit for each answer: models × cases × answers per case. A judge adds half a credit for each answer." },
					{ term: "Comparison", text: "1 credit for each model." },
					{ term: "Prompt test and answer watch", text: "1 credit each time." },
					{ term: "Generated test cases", text: "2 credits a case, and 1 for each document read." },
				],
			},
			{
				title: "Adding credits",
				note: "Buying online isn't offered everywhere, and neither is auto top-off. If you don't see one, contact support.",
				items: [
					{ term: "Credit pack", text: "adds to your balance as soon as the payment is confirmed. Credits from a pack that you haven't used can be refunded for 14 days: contact support." },
					{ term: "Auto top-off", text: "charges your saved card for a pack when your balance is at or below the threshold after a paid run, or when a member signs in, up to your monthly limit. Set the threshold above your largest usual run, so one never stops for lack of credits." },
					{ term: "Paused", text: "means a payment failed, was refunded or was disputed, or the card can't be charged automatically. Cards issued in India can't. Nothing more is charged until you turn auto top-off on again. Billing admins are told by email." },
				],
			},
			{
				title: "When credits run low",
				items: [
					{ text: "Everyone sees the balance in the account menu, and a badge at the top of the page when a quarter of a month's credits is left." },
					{ term: "Billing admins", text: "are told in the app and by email at 25% and at 10%, unless auto top-off will add credits. Free and Enterprise count from 1,000 credits." },
					{ term: "Members", text: "can ask for more with Request credits, in the account menu or beside the message that stopped a run." },
				],
			},
			{ title: "Card and invoices", items: [{ text: "Payment method and invoices opens Stripe, which handles our payments. It appears after your first purchase." }] },
			{ title: "Where did they go?", items: [{ text: "Open Credit Spend to see who and what used them." }] },
		],
	},
	"settings-governance": {
		title: "Governance",
		subtitle: "Who approves models, and what they must meet.",
		purpose: "Set who signs off a model, how personal data in test cases is handled, and which rules approved models are checked against. Organization admins can change these.",
		sections: [
			{
				title: "Run limits",
				items: [
					{ term: "Comparison watches", text: "the fastest a member can repeat a paid answer check." },
					{ term: "Benchmarks", text: "the fastest a member can repeat a benchmark. Also spaces out automatic quality re-checks of approved models." },
					{ term: "Same as the platform", text: "sets no limit of your own. You can choose slower than the platform's limit, never faster." },
					{ text: "A tighter limit also slows schedules people already saved. Loosen it and their own choice applies again. Runs started by hand aren't limited." },
				],
			},
			{
				title: "Decision approvals",
				items: [
					{ term: "Members finalize their own choice", text: "the default. A member writes a reason and the model is approved straight away, logged as self-approved." },
					{ term: "An approver must approve it", text: "the choice waits for someone with approval rights. The settings below appear only then." },
					{ term: "Approvers", text: "everyone whose role can approve, or only the people you pick. Those you pick still need such a role." },
					{ term: "Let approvers approve their own proposals", text: "each one is logged as self-approved." },
				],
			},
			{
				title: "Personal data in test data",
				items: [{ term: "Require a clean scan", text: "a benchmark won't run while its dataset has personal data nobody has dealt with. No credits are charged." }],
			},
			{
				title: "Compliance posture",
				items: [
					{ term: "Compliant", text: "the approved model meets every active policy." },
					{ term: "Noncompliant", text: "it breaks at least one. The reason is under its name." },
					{ term: "Manual review", text: "the registry doesn't say, so someone has to check with the provider." },
				],
			},
			{
				title: "Compliance policies",
				items: [
					{ term: "Status", text: "only Active policies are checked." },
					{ term: "Frameworks", text: "HIPAA for US health data, GDPR for personal data of people in the EU, SOC2 for audited security controls." },
					{ term: "Allowed regions", text: "separated by commas, such as eu-west-1, eu-central-1. If you fill this in, any other region breaks the policy. Leave it blank for no limit." },
					{ term: "Denied regions", text: "a model that uses any of these breaks the policy." },
				],
			},
			{
				title: "Audit trail",
				items: [
					{ term: "Action", text: "the name of what happened, such as recommendation.select." },
					{ term: "Resource type", text: "what it happened to, such as benchmark or project." },
					{ term: "Export", text: "follows the filters you set, up to 50,000 entries. Entries can't be edited or deleted here." },
				],
			},
		],
	},
	"settings-integrations": {
		title: "Integrations",
		subtitle: "Connect your own systems.",
		purpose: "Create keys so your systems can call WiseStack, and webhooks so WiseStack can tell your systems when something happens.",
		sections: [
			{
				title: "API keys",
				items: [
					{ term: "Key label", text: "where the key will be used, such as CI pipeline. Use a separate key for each place, so you can revoke one alone." },
					{ term: "Permissions", text: "tick only what that system needs." },
					{ term: "Copy this key now", text: "it is shown once. Keep it in a password manager or secret store, never in code or chat." },
					{ term: "Revoke", text: "stops the key for good. Anything still using it will fail." },
				],
			},
			{
				title: "Webhooks",
				items: [
					{ term: "Name", text: "the system that receives the events." },
					{ term: "URL", text: "an https address of yours that accepts POST requests." },
					{ term: "Event types", text: "tick the ones you will act on." },
					{ term: "Signature", text: "each request has an x-wisestack-signature header, so your system can check it came from us." },
				],
			},
			{
				title: "Reading deliveries",
				note: "Select a webhook to see its recent attempts.",
				items: [
					{ term: "HTTP 200 to 299", text: "your system accepted it." },
					{ term: "HTTP 400 or above", text: "your system refused it or failed." },
					{ term: "Attempt", text: "how many times this event has been sent." },
				],
			},
		],
	},
	"settings-reports": {
		title: "Enterprise reports",
		subtitle: "Snapshots for finance, audit and compliance.",
		purpose: "A report records the figures at the moment you generate it. It never changes afterwards, so you can point to what was known on that date.",
		sections: [
			{
				title: "Which one to generate",
				items: [
					{ term: "Cost planning", text: "projected production costs, from the projects' workload plans." },
					{ term: "Decision audit", text: "which models were chosen and approved." },
					{ term: "Compliance conformity", text: "how approved models stand against your policies." },
				],
			},
			{
				title: "Downloading",
				items: [
					{ term: "CSV", text: "opens in a spreadsheet. JSON is for other systems." },
					{ text: "Each download is recorded in the audit log." },
				],
			},
		],
	},
} satisfies Record<string, HelpTopic>;

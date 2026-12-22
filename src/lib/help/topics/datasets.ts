import type { HelpSection, HelpTopic } from "../types";

const samples = "/samples/golden-datasets";

/** What an uploaded file can hold; the same for a new dataset and a new version. */
const FILE_SECTIONS: HelpSection[] = [
	{
		title: "What the file needs",
		items: [
			{ text: "One row for each record, with input (the question or prompt) and expectedOutput (the answer you expect)." },
			{ text: "Column names can be in any order and any capitals. id, kind and tags are optional." },
			{ term: "CSV", text: "the first row names the columns. Put text with commas or line breaks in double quotes; spreadsheets do this when you save as CSV." },
			{ term: "JSON", text: "a list of records. JSONL has one record on each line." },
		],
	},
	{
		title: "Also read as they are",
		items: [
			{ text: "DeepEval and Ragas files." },
			{ text: "Logged requests from production: query, retrieved_chunks (a list, or split with | in a CSV) and an optional answer. You can switch how a file is read once it is chosen." },
		],
	},
	{
		title: "Sample files",
		links: [
			{ label: "Content moderation", href: `${samples}/sample-content-moderation.json`, download: "sample-content-moderation.json", note: "Yes or no labels for policy violations." },
			{ label: "Customer support", href: `${samples}/sample-customer-support.json`, download: "sample-customer-support.json", note: "Reference replies to customer questions." },
			{ label: "Structured extraction", href: `${samples}/sample-structured-labels.json`, download: "sample-structured-labels.json", note: "Answers written as JSON." },
		],
	},
];

export const datasetTopics = {
	datasets: {
		title: "Project datasets",
		subtitle: "The test cases your benchmarks run on.",
		purpose: "A dataset is a list of records. Each has an input (a question or prompt) and the answer you expect. A benchmark sends the inputs to each model and scores what comes back.",
		sections: [
			{
				title: "Ways to add one",
				items: [
					{ term: "Upload a file", text: "when you already have questions and answers." },
					{ term: "Generate from documents", text: "a model writes questions from your documents or pasted text, and you check them." },
					{ term: "Start from a template", text: "copy a ready-made dataset and make it yours." },
				],
			},
			{
				title: "How to read the list",
				items: [
					{ term: "Records", text: "20 or more gives results you can lean on. With fewer, results are marked as limited evidence." },
					{ term: "Personal data", text: "a scan found names, emails or similar in the records. Open the dataset to see where and fix it." },
					{ term: "Dataset generation", text: "work still in progress or waiting for you to check its questions." },
				],
			},
			{
				title: "Good to know",
				items: [{ text: "You only see datasets in this project." }],
			},
		],
	},
	"dataset-detail": {
		title: "Dataset details",
		subtitle: "Its records, versions and what uses it.",
		purpose: "Read the records, check what the dataset tests, and add a version when the records need to change.",
		sections: [
			{
				title: "What you can do",
				items: [
					{ term: "New version", text: "replaces every record. Earlier versions stay, and a benchmark keeps its version until you change it there." },
					{ term: "Edit name", text: "changes the name and description only." },
					{ term: "Delete", text: "removes the dataset and all its versions for good. Delete the benchmarks that use it first." },
				],
			},
			{
				title: "What it tests",
				items: [
					{ term: "Tests", text: "the kind of task. Benchmarks use it to suggest the right scores, so choose the closest one." },
					{ term: "Fields", text: "for extraction. Each expected answer is a JSON object with these names, scored one field at a time." },
					{ term: "Field type", text: "decides how values are compared. Money ignores currency signs and separators; dates are matched as dates; text ignores capitals and spacing." },
					{ term: "What a good answer does", text: "for research and open tasks: up to 25 checks a judge model applies to every answer. Make each one something you could answer yes or no, such as Cites a source for every price." },
				],
			},
			{
				title: "Personal data",
				note: "Every version is scanned.",
				items: [
					{ term: "Mask", text: "makes a new version with tokens such as [EMAIL] in place of the data." },
					{ term: "Remove", text: "makes a new version without the affected records." },
					{ term: "Keep it", text: "needs a reason of at least 20 characters, which goes in the audit log." },
				],
			},
			{
				title: "Labels on a record",
				items: [
					{ term: "To review", text: "a model filled in the answer and nobody has checked it." },
					{ term: "Drafted", text: "a model wrote this case from an example." },
					{ term: "Couldn't be read", text: "the model couldn't read the image. Fill in the fields yourself." },
				],
			},
		],
	},
	"dataset-review": {
		title: "Review records",
		subtitle: "Check each answer against its document.",
		purpose: "Benchmarks score models against these answers, so a wrong one here gives wrong scores. Go through each record and correct what the model filled in.",
		sections: [
			{
				title: "What to enter",
				items: [
					{ term: "Fields", text: "exactly what the document shows. The type beside each name says what fits." },
					{ term: "Lists", text: "one row for each item, such as each line on a receipt." },
					{ term: "It should be blank", text: "the document has no such value. A model that gives one is marked wrong." },
					{ term: "Don't score it", text: "leaves the field out for this record, whatever a model answers." },
				],
			},
			{
				title: "Saving",
				items: [
					{ term: "Mark reviewed", text: "saves and moves on. ⌘ or Ctrl + Enter does the same." },
					{ text: "Your first change can start a new version, so benchmarks that already ran keep the records they were scored against." },
				],
			},
		],
	},
	"dataset-import": {
		title: "Upload a file",
		subtitle: "Questions with the answers you expect.",
		purpose: "Use this when you already have questions and the answers you expect.",
		sections: [
			...FILE_SECTIONS,
			{
				title: "Before you save",
				items: [
					{ text: "Check the first records shown under the file." },
					{ text: "Say what you are testing, so benchmarks pick the right scores." },
				],
			},
		],
	},
	"dataset-documents": {
		title: "Generate from documents",
		subtitle: "A model writes questions; you check them.",
		purpose: "A model reads your documents and writes questions with expected answers. Nothing is added until you have checked them and saved.",
		sections: [
			{
				title: "Steps",
				steps: [
					"Choose one or more documents: PDF, DOCX, TXT or MD. Scanned PDFs have no text to read.",
					"Name the dataset and say how many questions to write for each document, from 1 to 20.",
					"Choose Generate questions. You can close the panel while it runs.",
					"Fix or remove questions, then save.",
				],
			},
			{
				title: "Question mix",
				items: [
					{ term: "Can't be answered", text: "0 to 50%. The passage with the answer is left out, so a good model says it doesn't know." },
					{ term: "Need two passages", text: "0 to 50%. The answer has to be put together from two places." },
					{ term: "Passages with each question", text: "5 to 10. The right passage is mixed with others, as a search would return them. More makes it harder." },
				],
			},
			{ title: "Cost", items: [{ text: "2 credits for each question you keep and 1 for each document, charged when you save." }] },
		],
	},
	"dataset-contexts": {
		title: "Generate from pasted text",
		subtitle: "A model writes questions; you check them.",
		purpose: "Paste text you already have, such as a policy, an FAQ or product notes. A model writes questions with expected answers from it.",
		sections: [
			{
				title: "Topics and passages",
				items: [
					{ text: "Use one box for each topic. Each topic gets its own questions, from 1 to 20." },
					{ text: "A line with only --- splits a box into passages." },
				],
			},
			{ title: "Cost", items: [{ text: "2 credits for each question you keep, charged when you save." }] },
		],
	},
	"dataset-check-questions": {
		title: "Check the questions",
		subtitle: "Fix or remove them before you save.",
		purpose: "Benchmarks score models against these answers, so a wrong answer here gives wrong scores.",
		sections: [
			{
				title: "What to check",
				items: [
					{ text: "Each question is one a real person would ask." },
					{ text: "Each expected answer is right. The passage it came from is under it." },
					{ text: "Tick “Its passages can't answer this” when a good model should say it doesn't know." },
					{ text: "Remove repeats and weak questions." },
				],
			},
			{
				title: "Good to know",
				items: [{ text: "Your changes are kept as you make them, so you can close this and come back. You pay for the questions you keep, when you save." }],
			},
		],
	},
	"dataset-new-version": {
		title: "Upload a new version",
		subtitle: "A new file replaces every record; earlier versions stay.",
		purpose: "The new file replaces every record in this dataset. Earlier versions stay, and benchmarks keep the version they were set up with until you change it there.",
		sections: [
			...FILE_SECTIONS,
			{ title: "Tip", items: [{ text: "Use the same column names as your first version. After you save, check the record count on the dataset's page." }] },
		],
	},
} satisfies Record<string, HelpTopic>;

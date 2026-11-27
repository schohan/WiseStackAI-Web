<script lang="ts">
	import type { DatasetGuideId } from "../../lib/datasets/dataset-guides";

	interface Props {
		guideId: DatasetGuideId;
	}

	let { guideId }: Props = $props();
</script>

{#if guideId === "list"}
	<section class="space-y-2">
		<p>
			Golden datasets hold test rows your evaluations run against. Each row has an
			<strong class="font-medium text-slate-800 dark:text-slate-200">input</strong> (prompt or message) and an
			<strong class="font-medium text-slate-800 dark:text-slate-200">expected output</strong> (ground truth).
		</p>
		<p>On this workspace page, you only see datasets linked to this workspace.</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			What you can do
		</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>
				<strong class="font-medium text-slate-800 dark:text-slate-200">Create Dataset</strong> — import your
				own file, generate from documents/contexts, or upload a new version later.
			</li>
			<li>
				<strong class="font-medium text-slate-800 dark:text-slate-200">Browse samples</strong> — import
				ready-made datasets (content moderation, support, extraction, and more).
			</li>
			<li>Click a dataset card to inspect versions, preview samples, edit metadata, or add versions.</li>
		</ul>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Row format
		</h3>
		<ul class="space-y-1.5 list-disc pl-4">
			<li><code class="text-xs text-slate-700 dark:text-slate-300">input</code> — required prompt or user message.</li>
			<li><code class="text-xs text-slate-700 dark:text-slate-300">expectedOutput</code> — required reference answer.</li>
			<li>
				<code class="text-xs text-slate-700 dark:text-slate-300">evaluationCriteria</code> — optional tags for
				rubrics or filters.
			</li>
		</ul>
	</section>
{:else if guideId === "samples"}
	<section class="space-y-2">
		<p>
			Sample datasets are curated golden sets you can import in one click. Use them to explore evaluations
			before preparing your own domain data.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			How to import
		</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>Browse by category and select a sample to preview its rows.</li>
			<li>Choose the team that should own the imported dataset (when not fixed by the workspace).</li>
			<li>Click import — the dataset appears in your workspace list and can be used in evaluations.</li>
		</ul>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			After import
		</h3>
		<p>
			Imported samples are regular golden datasets. You can open them to review rows, add versions, or
			attach them when running an evaluation.
		</p>
	</section>
{:else if guideId === "detail"}
	<section class="space-y-2">
		<p>
			This view shows one golden dataset: metadata, version history, and paginated sample rows for the
			selected version.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Actions
		</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li><strong class="font-medium text-slate-800 dark:text-slate-200">Edit</strong> — rename or update the description.</li>
			<li>
				<strong class="font-medium text-slate-800 dark:text-slate-200">Add Version</strong> — upload a new
				file to replace or extend samples (previous versions are kept).
			</li>
			<li>
				<strong class="font-medium text-slate-800 dark:text-slate-200">Delete</strong> — permanently
				remove the dataset and all versions.
			</li>
		</ul>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Version selector
		</h3>
		<p>
			Switch versions to compare sample counts and inspect historical uploads. Evaluations typically use
			the current (latest) version unless you pick another at run time.
		</p>
	</section>
{:else if guideId === "import"}
	<section class="space-y-2">
		<p>
			Import uploads a finished golden dataset file. Use this when you already have
			<strong class="font-medium text-slate-800 dark:text-slate-200">input</strong> /
			<strong class="font-medium text-slate-800 dark:text-slate-200">expectedOutput</strong> pairs prepared.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Supported formats
		</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li><strong class="font-medium text-slate-800 dark:text-slate-200">JSON</strong> — array of row objects.</li>
			<li><strong class="font-medium text-slate-800 dark:text-slate-200">CSV</strong> — columns for input, expected output, and optional criteria.</li>
			<li><strong class="font-medium text-slate-800 dark:text-slate-200">JSONL</strong> — one JSON object per line.</li>
		</ul>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Metadata
		</h3>
		<p>
			Set a name, optional description, and scope (team, org-wide, or evaluation-scoped when available).
			Download templates from the format help card on this page if you need a starting structure.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Other tabs
		</h3>
		<p>
			<strong class="font-medium text-slate-800 dark:text-slate-200">From documents</strong> and
			<strong class="font-medium text-slate-800 dark:text-slate-200">From contexts</strong> generate draft
			rows with AI instead of importing a finished file. Switch tabs if you want synthesis rather than a
			direct upload.
		</p>
	</section>
{:else if guideId === "documents"}
	<section class="space-y-2">
		<p>
			Upload source documents (PDFs, text files, etc.). Each document becomes one
			<strong class="font-medium text-slate-800 dark:text-slate-200">context</strong> for synthesis — the
			system extracts text and generates draft golden rows from it.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Workflow
		</h3>
		<ol class="space-y-2 list-decimal pl-4">
			<li>Fill in dataset metadata (name, scope).</li>
			<li>Upload one or more documents.</li>
			<li>Set synthesis options (max goldens per document, whether to generate expected outputs).</li>
			<li>Click <strong class="font-medium text-slate-800 dark:text-slate-200">Generate Goldens</strong> and wait for the job to finish.</li>
			<li>Review and edit draft rows, then save the dataset.</li>
		</ol>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Synthesis options
		</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>
				<strong class="font-medium text-slate-800 dark:text-slate-200">Max goldens per context</strong> —
				how many draft Q&amp;A rows to create per document.
			</li>
			<li>
				<strong class="font-medium text-slate-800 dark:text-slate-200">Generate expected outputs</strong>
				— include ground-truth answers in each draft row.
			</li>
		</ul>
		<p class="mt-2">Estimated credits scale with document count and max goldens per context.</p>
	</section>
{:else if guideId === "contexts"}
	<section class="space-y-2">
		<p>
			<strong class="font-medium text-slate-800 dark:text-slate-200">Context groups</strong> are themed sets
			of text chunks — background knowledge, docs, FAQs, product copy — used to synthesize draft golden
			dataset rows automatically.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			How to build groups
		</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>Click <strong class="font-medium text-slate-800 dark:text-slate-200">Add group</strong> for each themed topic.</li>
			<li>Paste text into the group textarea.</li>
			<li>
				Separate multiple chunks within one group with a line containing only
				<code class="text-xs text-slate-700 dark:text-slate-300">---</code>.
			</li>
		</ul>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Example
		</h3>
		<pre
			class="text-xs rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-900/50 p-3 overflow-x-auto text-slate-700 dark:text-slate-300 whitespace-pre-wrap"
		>Our API rate limit is 100 requests per minute.
---
Authentication uses Bearer tokens.</pre>
		<p class="mt-2">That is one context group with two chunks.</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			vs. From documents
		</h3>
		<p>
			Both paths feed the same synthesis pipeline. Use contexts when you already have text to paste; use
			documents when you have files to upload. Each group (or document) can produce up to
			<strong class="font-medium text-slate-800 dark:text-slate-200">max goldens per context</strong> draft
			rows for you to review before saving.
		</p>
	</section>
{:else if guideId === "synthesis-review"}
	<section class="space-y-2">
		<p>
			Synthesis finished. Review each draft row before saving — edit inputs, expected outputs, or remove
			rows you do not want in the final dataset.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			What to check
		</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>Inputs should be realistic prompts a user might send.</li>
			<li>Expected outputs should match your ground-truth standard.</li>
			<li>Remove duplicates or low-quality drafts.</li>
		</ul>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Save
		</h3>
		<p>
			When satisfied, click <strong class="font-medium text-slate-800 dark:text-slate-200">Save Dataset</strong>.
			Only rows with both input and expected output are kept.
		</p>
	</section>
{:else if guideId === "new-version"}
	<section class="space-y-2">
		<p>
			Upload a new file to create the next version of this dataset. Previous versions remain available for
			history and comparison.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Import only
		</h3>
		<p>
			New versions use the <strong class="font-medium text-slate-800 dark:text-slate-200">Import</strong> flow
			(JSON, CSV, or JSONL). Synthesis tabs are not shown when versioning an existing dataset.
		</p>
	</section>

	<section>
		<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
			Tip
		</h3>
		<p>
			Use the same column/field names as your first version so row validation stays consistent. After upload,
			open the dataset detail view and switch versions to confirm sample counts.
		</p>
	</section>
{/if}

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
			Golden datasets hold test rows your benchmarks run against. Each row has an
			<strong class="font-medium text-slate-800 dark:text-slate-200">input</strong> (prompt or message) and an
			<strong class="font-medium text-slate-800 dark:text-slate-200">expected output</strong> (ground truth).
		</p>
		<p>On this project page, you only see datasets linked to this project.</p>
	</section>

	<section>
		<h3 class="eyebrow mb-2">
			What you can do
		</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>
				<strong class="font-medium text-slate-800 dark:text-slate-200">Add dataset</strong>: upload your own file,
				or generate records from documents.
			</li>
			<li>
				<strong class="font-medium text-slate-800 dark:text-slate-200">Start from a template</strong>: import
				a ready-made dataset (content moderation, support, extraction, and more).
			</li>
			<li>Open a dataset to read and search its records, see which benchmarks use it, or add a version.</li>
		</ul>
	</section>

	<section>
		<h3 class="eyebrow mb-2">
			Row format
		</h3>
		<ul class="space-y-1.5 list-disc pl-4">
			<li><code class="text-xs text-slate-700 dark:text-slate-300">input</code> — required prompt or user message.</li>
			<li><code class="text-xs text-slate-700 dark:text-slate-300">expectedOutput</code> — required reference answer.</li>
			<li>
				<code class="text-xs text-slate-700 dark:text-slate-300">evaluationCriteria</code> — optional, kept as tags.
			</li>
		</ul>
	</section>
{:else if guideId === "detail"}
	<section class="space-y-2">
		<p>
			This view shows one golden dataset: metadata, version history, and paginated sample rows for the
			selected version.
		</p>
	</section>

	<section>
		<h3 class="eyebrow mb-2">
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
		<h3 class="eyebrow mb-2">
			Version selector
		</h3>
		<p>
			Switch versions to compare sample counts and inspect historical uploads. Benchmarks typically use
			the current (latest) version unless you pick another at run time.
		</p>
	</section>
{:else if guideId === "import"}
	<section>
		<p>Use this when you already have questions and the answers you expect.</p>
	</section>

	<section>
		<h3 class="eyebrow mb-2">What the file needs</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>A row for each record, with <strong class="font-medium text-ink">input</strong> (the question or prompt) and <strong class="font-medium text-ink">expectedOutput</strong> (the answer you expect).</li>
			<li>In a CSV, text with commas or line breaks goes in double quotes. Spreadsheets do this for you when you save as CSV.</li>
			<li>Column names can be in any order and any capitals. <strong class="font-medium text-ink">id</strong>, <strong class="font-medium text-ink">kind</strong> and <strong class="font-medium text-ink">tags</strong> are optional.</li>
		</ul>
	</section>

	<section>
		<h3 class="eyebrow mb-2">Also read as they are</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>DeepEval and Ragas files.</li>
			<li>Logged requests from production, with the passages your search returned. You can switch how a file is read once it is chosen.</li>
		</ul>
	</section>

	<section>
		<h3 class="eyebrow mb-2">Before you save</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>Check the first records shown under the file.</li>
			<li>Say what you are testing, so benchmarks pick the right scores.</li>
		</ul>
	</section>
{:else if guideId === "documents"}
	<section>
		<p>A model reads your documents and writes questions with expected answers. Nothing is added until you have checked them and saved.</p>
	</section>

	<section>
		<h3 class="eyebrow mb-2">Steps</h3>
		<ol class="space-y-2 list-decimal pl-4">
			<li>Choose one or more documents: PDF, DOCX, TXT or MD. Scanned PDFs have no text to read.</li>
			<li>Name the dataset and say how many questions to write for each document.</li>
			<li>Choose <strong class="font-medium text-ink">Generate questions</strong>. You can close the panel while it runs.</li>
			<li>Fix or remove questions, then save.</li>
		</ol>
	</section>

	<section>
		<h3 class="eyebrow mb-2">Question mix</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li><strong class="font-medium text-ink">Can't be answered</strong>: the passage with the answer is left out. A good model says it doesn't know.</li>
			<li><strong class="font-medium text-ink">Need two passages</strong>: the answer has to be put together from two places.</li>
			<li>The rest are answered by one passage, mixed with others as a search would return them.</li>
		</ul>
	</section>

	<section>
		<h3 class="eyebrow mb-2">Cost</h3>
		<p>2 credits for each question you keep and 1 for each document, charged when you save.</p>
	</section>
{:else if guideId === "contexts"}
	<section>
		<p>Paste text you already have, such as a policy, an FAQ or product notes. A model writes questions with expected answers from it.</p>
	</section>

	<section>
		<h3 class="eyebrow mb-2">Topics and passages</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>Use one box for each topic. Each topic gets its own questions.</li>
			<li>A line with only <code>---</code> splits a box into passages.</li>
		</ul>
	</section>

	<section>
		<h3 class="eyebrow mb-2">Cost</h3>
		<p>2 credits for each question you keep, charged when you save.</p>
	</section>
{:else if guideId === "synthesis-review"}
	<section>
		<p>Benchmarks score models against these answers, so a wrong answer here gives wrong scores.</p>
	</section>

	<section>
		<h3 class="eyebrow mb-2">What to check</h3>
		<ul class="space-y-2 list-disc pl-4">
			<li>Each question is one a real person would ask.</li>
			<li>Each expected answer is right. The passage it came from is under it.</li>
			<li>Tick “Its passages can't answer this” when a good model should say it doesn't know.</li>
			<li>Remove repeats and weak questions.</li>
		</ul>
	</section>

	<section>
		<p>Your changes are kept as you make them, so you can close this and come back. You pay for the questions you keep, when you save.</p>
	</section>
{:else if guideId === "new-version"}
	<section class="space-y-2">
		<p>
			The new file replaces every record in this dataset. Earlier versions stay, and benchmarks keep the
			version they were set up with until you change it there.
		</p>
	</section>

	<section>
		<h3 class="eyebrow mb-2">
			Tip
		</h3>
		<p>
			Use the same column/field names as your first version so row validation stays consistent. After upload,
			open the dataset detail view and switch versions to confirm sample counts.
		</p>
	</section>
{/if}

<script lang="ts">
	import GuideSlideOver from "../shared/GuideSlideOver.svelte";
	import DatasetGuideContent from "./DatasetGuideContent.svelte";
	import { DATASET_GUIDE_META, type DatasetGuideId } from "../../lib/datasets/dataset-guides";

	interface Props {
		guideId: DatasetGuideId;
		class?: string;
	}

	let { guideId, class: className = "" }: Props = $props();

	let open = $state(false);

	const meta = $derived(DATASET_GUIDE_META[guideId]);

	function toggle() {
		open = !open;
	}

	function close() {
		open = false;
	}
</script>

<button
	type="button"
	class="inline-flex items-center justify-center rounded-full p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-gray-800 transition-colors {className}"
	aria-label="Open guide: {meta.title}"
	aria-expanded={open}
	onclick={toggle}
>
	<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
		<path
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-width="2"
			d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
		/>
	</svg>
</button>

<GuideSlideOver open={open} title={meta.title} subtitle={meta.subtitle} onclose={close}>
	<DatasetGuideContent {guideId} />
</GuideSlideOver>

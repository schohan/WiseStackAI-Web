<script lang="ts">
	import { safeMediaSrc, type GeneratedAsset, type GeneratedMediaKind } from "../../lib/generated-output";

	interface Props {
		text?: string;
		assets?: GeneratedAsset[];
	}

	let { text, assets = [] }: Props = $props();

	const labels: Record<GeneratedMediaKind, string> = {
		image: "Image",
		audio: "Audio",
		video: "Video",
	};

	const rendered = $derived(
		assets.flatMap((asset, index) => {
			const src = safeMediaSrc(asset.url, asset.kind);
			if (!src) return [];
			return [
				{
					key: `${asset.kind}-${index}`,
					kind: asset.kind,
					src,
					alt: asset.alt,
					poster: asset.posterUrl ? safeMediaSrc(asset.posterUrl, "image") : null,
				},
			];
		}),
	);
</script>

{#if rendered.length > 0}
	<div class="space-y-3">
		{#each rendered as asset (asset.key)}
			<figure class="space-y-1.5">
				<figcaption class="text-xs font-medium uppercase tracking-wide text-slate-500">
					{labels[asset.kind]}
				</figcaption>
				{#if asset.kind === "image"}
					<img
						src={asset.src}
						alt={asset.alt ?? "Generated image"}
						class="max-h-80 w-full rounded-md border border-slate-200 bg-slate-950 object-contain dark:border-gray-700"
					/>
				{:else if asset.kind === "audio"}
					<audio controls src={asset.src} class="w-full" preload="metadata">
						{asset.alt ?? "Generated audio"}
					</audio>
				{:else}
					<video
						controls
						playsinline
						src={asset.src}
						poster={asset.poster ?? undefined}
						class="max-h-80 w-full rounded-md bg-slate-950"
						preload="metadata"
					>
						{asset.alt ?? "Generated video"}
					</video>
				{/if}
			</figure>
		{/each}
	</div>
{/if}
{#if text}
	<p class="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{text}</p>
{/if}

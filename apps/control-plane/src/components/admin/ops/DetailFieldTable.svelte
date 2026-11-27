<script lang="ts">
	import StatusBadge from "./StatusBadge.svelte";

	export type DetailField =
		| { kind: "text"; label: string; value: string | null | undefined; mono?: boolean }
		| { kind: "number"; label: string; value: number | null | undefined }
		| { kind: "badge"; label: string; value: string }
		| { kind: "link"; label: string; text: string; onclick: () => void }
		| { kind: "href"; label: string; text: string; href: string };

	interface Props {
		title?: string;
		fields: DetailField[];
	}

	let { title, fields }: Props = $props();

	function displayText(value: string | null | undefined): string {
		if (value == null || value === "") return "—";
		return value;
	}

	function displayNumber(value: number | null | undefined): string {
		if (value == null || Number.isNaN(value)) return "—";
		return String(value);
	}
</script>

<section class="rounded-lg border border-slate-200 dark:border-gray-700 overflow-hidden">
	{#if title}
		<div class="border-b border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800/50 px-3 py-2">
			<h3 class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h3>
		</div>
	{/if}
	<table class="min-w-full text-sm">
		<tbody class="divide-y divide-slate-200 dark:divide-gray-700">
			{#each fields as field}
				<tr>
					<th
						scope="row"
						class="w-40 shrink-0 px-3 py-2 text-left align-top text-xs font-medium text-slate-500 dark:text-slate-400"
					>
						{field.label}
					</th>
					<td class="px-3 py-2 text-slate-900 dark:text-slate-100">
						{#if field.kind === "text"}
							<span class:list={["break-all", field.mono && "font-mono text-xs"]}>
								{displayText(field.value)}
							</span>
						{:else if field.kind === "number"}
							{displayNumber(field.value)}
						{:else if field.kind === "badge"}
							<StatusBadge status={field.value} />
						{:else if field.kind === "link"}
							<button
								type="button"
								onclick={field.onclick}
								class="text-brand-600 dark:text-brand-400 hover:underline text-left"
							>
								{field.text}
							</button>
						{:else if field.kind === "href"}
							<a href={field.href} class="text-brand-600 dark:text-brand-400 hover:underline">
								{field.text}
							</a>
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</section>

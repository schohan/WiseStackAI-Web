<script lang="ts">
	import DatasetIntakeShell from "./intake/DatasetIntakeShell.svelte";
	import type { IntakeMode, Sample } from "./intake/types";

	interface Team {
		_id: string;
		name: string;
	}

	type DatasetScope = "org" | "team" | "benchmark";

	interface Props {
		orgId: string;
		initialSample?: Sample;
		teams: Team[];
		datasetId?: string;
		defaultTeamId?: string;
		defaultScope?: DatasetScope;
		presetId?: string;
		benchmarkId?: string;
		resumeSynthesisJobId?: string;
		allowOrgScope?: boolean;
		allowBenchmarkScope?: boolean;
		embedded?: boolean;
		initialMode?: IntakeMode;
		enabledModes?: IntakeMode[];
		showPageHeader?: boolean;
		onsave: (datasetId?: string) => void;
		oncancel: () => void;
	}

	let props: Props = $props();
</script>

<DatasetIntakeShell {...props} />

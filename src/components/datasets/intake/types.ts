<script lang="ts">
	export interface Sample {
		input: string;
		expectedOutput: string;
		evaluationCriteria?: string[];
		context?: string[];
		sourceFile?: string;
	}

	export type DatasetScope = "org" | "team" | "evaluation";
	export type IntakeMode = "import" | "documents" | "contexts";

	export interface Team {
		_id: string;
		name: string;
	}

	export interface IntakeMetadata {
		name: string;
		description: string;
		scope: DatasetScope;
		selectedTeamId: string;
	}
</script>

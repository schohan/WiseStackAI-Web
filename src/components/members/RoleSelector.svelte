<script lang="ts">
	interface Role {
		_id: string;
		name: string;
		scope: string;
		description: string;
	}

	interface Props {
		roles: Role[];
		value?: string;
		onchange?: (value: string, role: Role) => void;
		disabled?: boolean;
		mode?: "name" | "id";
		/** Lets a `<label for>` name the select. */
		id?: string;
	}

	let { roles, value = "", onchange, disabled = false, mode = "name", id }: Props = $props();

	let orgRoles = $derived(roles.filter((r) => r.scope === "organization"));
	let teamRoles = $derived(roles.filter((r) => r.scope === "team"));

	function formatRoleName(name: string): string {
		return name
			.replace(/_/g, " ")
			.replace(/\b\w/g, (c) => c.toUpperCase());
	}

	function getValue(role: Role): string {
		return mode === "id" ? role._id : role.name;
	}

	function handleChange(e: Event) {
		const select = e.target as HTMLSelectElement;
		const selected = roles.find((r) => getValue(r) === select.value);
		if (selected) {
			onchange?.(select.value, selected);
		}
	}

	let currentValue = $derived(
		mode === "id"
			? value
			: roles.find((r) => r.name === value || r._id === value)?.name ?? value,
	);
</script>

<select
	{id}
	class="form-select min-w-0 max-w-full"
	value={currentValue}
	onchange={handleChange}
	{disabled}
>
	<option value="" disabled>Select a role</option>
	{#if orgRoles.length > 0}
		<optgroup label="Organization Roles">
			{#each orgRoles as role}
				<option value={getValue(role)} title={role.description}>
					{formatRoleName(role.name)}
				</option>
			{/each}
		</optgroup>
	{/if}
	{#if teamRoles.length > 0}
		<optgroup label="Team Roles">
			{#each teamRoles as role}
				<option value={getValue(role)} title={role.description}>
					{formatRoleName(role.name)}
				</option>
			{/each}
		</optgroup>
	{/if}
</select>

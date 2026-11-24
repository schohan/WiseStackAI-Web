<script lang="ts">
  import { onMount } from "svelte";
  import ControlPlaneConsole from "./ControlPlaneConsole.svelte";
  import ExecutionPlaneConsole from "./ExecutionPlaneConsole.svelte";
  import { CONTROL_PLANE_COUNTERPARTS, type ControlPlaneOperation } from "../../../lib/modules/admin/control-plane-console";

  let { operations }: { operations: ControlPlaneOperation[] } = $props();
  const counterparts = $derived(Object.fromEntries(
    Object.entries(CONTROL_PLANE_COUNTERPARTS).map(([id, key]) => [
      id, operations.find(({ method, path }) => method + " " + path === key),
    ]),
  ));
  let selected = $state<ControlPlaneOperation>();
  let plane = $state<"execution" | "control">("execution");
  let ready = $state(false);
  onMount(() => { ready = true; });
</script>

<div inert={!ready}>
  <nav aria-label="API plane" class="mb-4 flex gap-2">
    <button type="button" class="btn {plane === 'execution' ? 'btn--primary' : 'btn--secondary'}"
      aria-pressed={plane === "execution"} onclick={() => plane = "execution"}>
      Execution plane
    </button>
    <button type="button" class="btn {plane === 'control' ? 'btn--primary' : 'btn--secondary'}"
      aria-pressed={plane === "control"} onclick={() => plane = "control"}>
      Control plane
    </button>
  </nav>

  <div hidden={plane !== "execution"}>
    <ExecutionPlaneConsole {counterparts} onCompare={(operation) => {
      selected = operation;
      plane = "control";
    }} />
  </div>
  {#if plane === "control"}
    <ControlPlaneConsole {operations} initialOperation={selected} />
  {/if}
</div>

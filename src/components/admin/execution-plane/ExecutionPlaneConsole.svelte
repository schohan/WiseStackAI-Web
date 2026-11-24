<script lang="ts">
	import { onMount } from "svelte";
	import {
		CONSOLE_FLOWS,
		CONSOLE_GROUPS,
		OPERATIONS,
		clipForHistory,
		getOperation,
		readJobId,
		readJobIds,
		readJobStatus,
		type ConsoleOperation,
	} from "../../../lib/modules/admin/execution-plane-console";

	import type { ControlPlaneOperation } from "../../../lib/modules/admin/control-plane-console";

	let { counterparts, onCompare }: {
		counterparts: Record<string, ControlPlaneOperation | undefined>;
		onCompare: (operation: ControlPlaneOperation) => void;
	} = $props();

	interface ExchangeView {
		method: string;
		path: string;
		status: number;
		durationMs: number;
		requestBody: unknown;
		responseBody: unknown;
	}

	interface HistoryEntry {
		id: string;
		at: string;
		operationId: string;
		method: string;
		path: string;
		status: number;
		durationMs: number;
		pathParams: Record<string, string>;
		requestBody: unknown;
		responseBody: unknown;
	}

	interface PollSample {
		at: string;
		http: number;
		status: string;
	}

	const HISTORY_KEY = "wsa.execution-plane-console.history";
	const JOB_KEY = "wsa.execution-plane-console.job";

	let operationId = $state("healthz");
	let pathParams = $state<Record<string, string>>({});
	let bodyText = $state("");
	let bodyError = $state<string | null>(null);
	let baseUrl = $state<string | null>(null);
	let baseUrlError = $state<string | null>(null);
	let sending = $state(false);
	let polling = $state(false);
	let proxyError = $state<string | null>(null);
	let exchange = $state<ExchangeView | null>(null);
	let history = $state<HistoryEntry[]>([]);
	let search = $state("");
	let audience = $state("");
	let pollLog = $state<PollSample[]>([]);
	let activeJobId = $state("");
	let hydrated = $state(false);
	let synthesisModel = $state<{
		inferenceId: string | null;
		displayName: string | null;
		providerSlug: string | null;
	} | null>(null);
	let synthesisMode = $state<"mock" | "live" | null>(null);
	let copied = $state<string | null>(null);

	let pollToken = 0;
	let requestGen = 0;
	const drafts = new Map<string, { bodyText: string; params: Record<string, string> }>();

	const operation = $derived(getOperation(operationId) ?? OPERATIONS[0]);

	const counterpart = $derived(counterparts[operation.id.replace(/-mock-alias$/, "")]);

	const visibleGroups = $derived.by(() => {
		const query = search.trim().toLowerCase();
		return CONSOLE_GROUPS.map((name) => ({
			name,
			ops: OPERATIONS.filter((item) => {
				if (item.group !== name) return false;
				const related = counterparts[item.id.replace(/-mock-alias$/, "")];
				if (audience === "execution" && related) return false;
				if (audience === "control" && !related) return false;
				if (audience === "customer" && related?.audience !== "Customer API") return false;
				if (!query) return true;
				return (
					item.summary.toLowerCase().includes(query) ||
					item.pathTemplate.toLowerCase().includes(query) ||
					item.method.toLowerCase().includes(query) ||
					item.id.includes(query)
				);
			}),
		})).filter((group) => group.ops.length > 0);
	});

	const responseJobIds = $derived(exchange ? readJobIds(exchange.responseBody) : []);

	const synthesisRequestNote = $derived.by(() => {
		if (operation.id !== "synthesis-run" || !bodyText.trim()) return null;
		let modelId: string | null = null;
		try {
			const body = JSON.parse(bodyText) as { model?: { inference_id?: string } };
			modelId = body.model?.inference_id?.trim() || null;
		} catch {
			return null;
		}
		if (synthesisMode === "mock") {
			return modelId
				? `Mock runner. ${modelId} is on this request and will not be called.`
				: "Mock runner. No model will be called.";
		}
		if (synthesisMode === "live") {
			return modelId
				? `Live synthesis will call ${modelId}.`
				: "Live synthesis requires a model. This request has none.";
		}
		return modelId ? `Model on this request: ${modelId}.` : "No model on this request.";
	});

	function methodTone(method: string): string {
		return method === "GET"
			? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
			: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200";
	}

	function statusTone(status: number): string {
		if (status >= 200 && status < 300) {
			return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200";
		}
		if (status >= 400 && status < 500) {
			return "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200";
		}
		return "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200";
	}

	function pretty(value: unknown): string {
		if (
			value &&
			typeof value === "object" &&
			"truncated" in value &&
			(value as { truncated?: boolean }).truncated === true &&
			typeof (value as { preview?: unknown }).preview === "string"
		) {
			return `${(value as { preview: string }).preview}\n\n… shortened in history`;
		}
		try {
			return JSON.stringify(value, null, 2) ?? "null";
		} catch {
			return String(value);
		}
	}

	function isClipped(value: unknown): boolean {
		return Boolean(
			value &&
				typeof value === "object" &&
				(value as { truncated?: boolean }).truncated === true,
		);
	}

	function rememberDraft() {
		drafts.set(operationId, { bodyText, params: { ...pathParams } });
	}

	function syncHash(id: string) {
		if (typeof window === "undefined") return;
		const url = new URL(window.location.href);
		url.hash = id;
		window.history.replaceState(null, "", url);
	}

	function stopInFlight() {
		requestGen += 1;
		pollToken += 1;
		polling = false;
		sending = false;
	}

	function applyPreset(op: ConsoleOperation, presetId: string) {
		const preset = op.presets.find((item) => item.id === presetId);
		if (!preset) return;
		const body = preset.build();
		if (op.id === "synthesis-run" && synthesisModel?.inferenceId && !body.model) {
			body.model = {
				inference_id: synthesisModel.inferenceId,
				...(synthesisModel.displayName ? { display_name: synthesisModel.displayName } : {}),
				...(synthesisModel.providerSlug ? { provider_slug: synthesisModel.providerSlug } : {}),
			};
		}
		bodyText = JSON.stringify(body, null, 2);
		bodyError = null;
		exchange = null;
		pollLog = [];
		const jobId = readJobId(body);
		if (jobId) activeJobId = jobId;
	}

	function loadOperation(id: string, presetId?: string, preferActiveJob = false) {
		const next = getOperation(id);
		if (!next) return;
		stopInFlight();
		rememberDraft();
		operationId = next.id;
		exchange = null;
		pollLog = [];
		const saved = presetId ? undefined : drafts.get(next.id);
		if (saved) {
			bodyText = saved.bodyText;
			pathParams = { ...saved.params };
		} else {
			const params: Record<string, string> = {};
			for (const param of next.pathParams) {
				params[param.name] = param.name === "job_id" ? activeJobId : "";
			}
			pathParams = params;
			bodyText = "";
		}
		if (preferActiveJob) {
			for (const param of next.pathParams) {
				if (param.name === "job_id") pathParams = { ...pathParams, job_id: activeJobId };
			}
		}
		if (presetId) applyPreset(next, presetId);
		bodyError = null;
		proxyError = null;
		syncHash(next.id);
	}

	function setParam(name: string, value: string) {
		pathParams = { ...pathParams, [name]: value };
		if (name === "job_id") activeJobId = value.trim();
	}

	function useJob(jobId: string, nextOperationId: string) {
		activeJobId = jobId;
		drafts.delete(nextOperationId);
		loadOperation(nextOperationId, undefined, true);
	}

	function pushHistory(view: ExchangeView, capturedOperationId = operationId, capturedParams = pathParams) {
		const entry: HistoryEntry = {
			id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
			at: new Date().toISOString(),
			operationId: capturedOperationId,
			method: view.method,
			path: view.path,
			status: view.status,
			durationMs: view.durationMs,
			pathParams: { ...capturedParams },
			requestBody: clipForHistory(view.requestBody),
			responseBody: clipForHistory(view.responseBody),
		};
		history = [entry, ...history].slice(0, 25);
	}

	function openHistory(entry: HistoryEntry) {
		loadOperation(entry.operationId);
		pathParams = { ...entry.pathParams };
		if (entry.requestBody && !isClipped(entry.requestBody)) {
			bodyText = JSON.stringify(entry.requestBody, null, 2);
		}
		exchange = {
			method: entry.method,
			path: entry.path,
			status: entry.status,
			durationMs: entry.durationMs,
			requestBody: entry.requestBody,
			responseBody: entry.responseBody,
		};
		proxyError = null;
		const jobId = readJobId(entry.responseBody) ?? readJobId(entry.requestBody);
		if (jobId) activeJobId = jobId;
	}

	async function copyText(label: string, value: string) {
		try {
			await navigator.clipboard.writeText(value);
			copied = label;
			setTimeout(() => {
				if (copied === label) copied = null;
			}, 1200);
		} catch {
			copied = null;
		}
	}

	function formatBody() {
		if (!bodyText.trim()) return;
		try {
			bodyText = JSON.stringify(JSON.parse(bodyText), null, 2);
			bodyError = null;
		} catch (err) {
			bodyError = err instanceof Error ? err.message : "Invalid JSON";
		}
	}

	async function send(record = true): Promise<ExchangeView | null> {
		const op = operation;
		const capturedOperationId = op.id;
		const capturedParams = { ...pathParams };
		let parsedBody: unknown;
		if (op.bodyKind === "json") {
			if (!bodyText.trim()) {
				bodyError = "Choose a preset or paste a JSON object.";
				return null;
			}
			try {
				parsedBody = JSON.parse(bodyText);
			} catch (err) {
				bodyError = err instanceof Error ? err.message : "Invalid JSON";
				return null;
			}
		}
		bodyError = null;
		const gen = ++requestGen;
		sending = true;
		proxyError = null;
		try {
			const res = await fetch("/api/admin/ops/execution-plane/invoke", {
				method: "POST",
				credentials: "include",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					operationId: op.id,
					pathParams: capturedParams,
					body: parsedBody,
				}),
			});
			const payload = (await res.json().catch(() => ({}))) as {
				error?: string;
				exchange?: ExchangeView;
			};
			if (gen !== requestGen) return null;
			if (!res.ok || !payload.exchange) {
				proxyError = payload.error ?? `The console proxy returned HTTP ${res.status}`;
				return null;
			}
			exchange = payload.exchange;
			const jobId = readJobId(payload.exchange.responseBody) ?? readJobId(payload.exchange.requestBody);
			if (jobId) activeJobId = jobId;
			if (record) pushHistory(payload.exchange, capturedOperationId, capturedParams);
			return payload.exchange;
		} catch (err) {
			if (gen !== requestGen) return null;
			proxyError = err instanceof Error ? err.message : "Request failed";
			return null;
		} finally {
			if (gen === requestGen) sending = false;
		}
	}

	function wait(ms: number, token: number): Promise<boolean> {
		return new Promise((resolve) => {
			const started = Date.now();
			const timer = setInterval(() => {
				if (pollToken !== token) {
					clearInterval(timer);
					resolve(false);
					return;
				}
				if (Date.now() - started >= ms) {
					clearInterval(timer);
					resolve(true);
				}
			}, 100);
		});
	}

	async function pollUntilTerminal() {
		const op = operation;
		if (!op.terminalStatuses.length || polling) return;
		const token = ++pollToken;
		polling = true;
		pollLog = [];
		let previous = "";
		for (let attempt = 0; attempt < 20; attempt += 1) {
			if (pollToken !== token) break;
			const view = await send(false);
			if (pollToken !== token) break;
			if (!view) break;
			const jobStatus = readJobStatus(view.responseBody) ?? "—";
			pollLog = [...pollLog, { at: new Date().toISOString(), http: view.status, status: jobStatus }];
			const stamp = `${view.status}:${jobStatus}`;
			const terminal = op.terminalStatuses.includes(jobStatus) || view.status >= 400;
			if (stamp !== previous || terminal) {
				pushHistory(view, op.id, { ...pathParams });
				previous = stamp;
			}
			if (terminal) break;
			const keepGoing = await wait(800, token);
			if (!keepGoing) break;
		}
		if (pollToken === token) polling = false;
	}

	function stopPoll() {
		stopInFlight();
	}

	function onBodyKeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
			event.preventDefault();
			void send();
		}
	}

	$effect(() => {
		if (!hydrated || typeof sessionStorage === "undefined") return;
		sessionStorage.setItem(HISTORY_KEY, JSON.stringify(history));
		sessionStorage.setItem(JOB_KEY, activeJobId);
	});

	onMount(() => {
		try {
			const storedJob = sessionStorage.getItem(JOB_KEY);
			if (storedJob) activeJobId = storedJob;
			const storedHistory = sessionStorage.getItem(HISTORY_KEY);
			if (storedHistory) {
				const parsed = JSON.parse(storedHistory) as HistoryEntry[];
				if (Array.isArray(parsed)) history = parsed.slice(0, 25);
			}
		} catch {
			history = [];
		}
		const hash = window.location.hash.replace(/^#/, "");
		loadOperation(getOperation(hash) ? hash : "healthz");
		hydrated = true;
		void fetch("/api/admin/platform-models", { credentials: "include" })
			.then(async (res) => {
				if (!res.ok) return;
				const payload = (await res.json()) as {
					modes?: { synthesisMode?: "mock" | "live" | null };
					useCases?: Array<{
						useCaseId: string;
						inferenceId: string | null;
						displayName: string | null;
						providerSlug: string | null;
					}>;
				};
				synthesisMode = payload.modes?.synthesisMode ?? null;
				const row = payload.useCases?.find((item) => item.useCaseId === "goldenSynthesis");
				synthesisModel = row
					? {
							inferenceId: row.inferenceId,
							displayName: row.displayName,
							providerSlug: row.providerSlug,
						}
					: null;
			})
			.catch(() => {
				synthesisModel = null;
			});
		void fetch("/api/admin/ops/execution-plane/invoke", { credentials: "include" })
			.then(async (res) => {
				const payload = (await res.json().catch(() => ({}))) as { baseUrl?: string; error?: string };
				if (!res.ok) {
					baseUrlError = payload.error ?? `Could not read the execution plane URL (HTTP ${res.status})`;
					return;
				}
				baseUrl = payload.baseUrl ?? null;
			})
			.catch(() => {
				baseUrlError = "Could not read the execution plane URL";
			});
	});
</script>

<div class="space-y-4">
	<div class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
		Calls go to the execution plane configured for this environment. The service token stays on the server.
		Mock presets do not call a live model. Runtime and Live presets can.
	</div>

	<div class="flex flex-wrap items-end gap-3">
		<label class="block min-w-[16rem] flex-1">
			<span class="text-xs font-medium text-slate-500 dark:text-slate-400">Active job id</span>
			<input
				class="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm text-slate-900 dark:border-gray-600 dark:bg-gray-900 dark:text-slate-100"
				placeholder="Filled when you submit or pick a job"
				value={activeJobId}
				oninput={(event) => {
					activeJobId = event.currentTarget.value.trim();
					if (operation.pathParams.some((param) => param.name === "job_id")) {
						pathParams = { ...pathParams, job_id: activeJobId };
					}
				}}
			/>
		</label>
		<p class="text-xs text-slate-500 dark:text-slate-400">
			{#if baseUrl}
				Target <span class="font-mono text-slate-700 dark:text-slate-200">{baseUrl}</span>
			{:else if baseUrlError}
				{baseUrlError}
			{:else}
				Reading target URL…
			{/if}
		</p>
	</div>

	<section class="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
		{#each CONSOLE_FLOWS as flow (flow.id)}
			<div class="rounded-lg border border-slate-200 p-3 dark:border-gray-700">
				<h2 class="text-sm font-semibold text-slate-900 dark:text-white">{flow.title}</h2>
				<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{flow.summary}</p>
				<ol class="mt-2 flex flex-wrap gap-1.5">
					{#each flow.steps as step, index (step.operationId + step.label)}
						<li>
							<button
								type="button"
								class="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:border-brand-500 hover:text-brand-700 dark:border-gray-600 dark:text-slate-200 dark:hover:text-brand-300"
								onclick={() => loadOperation(step.operationId, step.presetId, true)}
							>
								{index + 1}. {step.label}
							</button>
						</li>
					{/each}
				</ol>
			</div>
		{/each}
	</section>

	<div class="grid items-start gap-4 xl:grid-cols-[16rem_minmax(0,1fr)_18rem]">
		<aside class="rounded-lg border border-slate-200 dark:border-gray-700 xl:max-h-[calc(100vh-8rem)] xl:overflow-auto">
			<div class="sticky top-0 z-10 border-b border-slate-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-900">
				<label class="block">
					<span class="sr-only">Filter operations</span>
					<input
						class="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-950 dark:text-slate-100"
						placeholder="Filter {OPERATIONS.length} methods"
						bind:value={search}
					/>
				</label>
				<select class="mt-2 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-950" aria-label="Filter by control plane coverage" bind:value={audience}>
					<option value="">All operations</option>
					<option value="execution">Execution plane only</option>
					<option value="control">Has a control plane counterpart</option>
					<option value="customer">Has a customer API counterpart</option>
				</select>
			</div>
			{#if visibleGroups.length === 0}
				<p class="p-3 text-sm text-slate-500">No methods match.</p>
			{/if}
			{#each visibleGroups as group (group.name)}
				<div class="border-b border-slate-100 px-2 py-2 dark:border-gray-800">
					<h3 class="px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{group.name}</h3>
					<ul class="mt-1 space-y-0.5">
						{#each group.ops as item (item.id)}
							<li>
								<button
									type="button"
									class="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left text-sm {item.id === operation.id
										? 'bg-slate-100 dark:bg-gray-800'
										: 'hover:bg-slate-50 dark:hover:bg-gray-800/60'}"
									onclick={() => loadOperation(item.id)}
								>
									<span class="mt-0.5 rounded px-1 font-mono text-[10px] font-semibold {methodTone(item.method)}">
										{item.method}
									</span>
									<span class="min-w-0">
										<span class="block text-slate-800 dark:text-slate-100">{item.summary}</span>
										<span class="block truncate font-mono text-[11px] text-slate-400">{item.pathTemplate}</span>
									</span>
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</aside>

		<section class="min-w-0 space-y-3">
			<div class="rounded-lg border border-slate-200 p-3 dark:border-gray-700">
				<div class="flex flex-wrap items-center gap-2">
					<span class="rounded px-1.5 py-0.5 font-mono text-xs font-semibold {methodTone(operation.method)}">
						{operation.method}
					</span>
					<code class="font-mono text-sm text-slate-900 dark:text-slate-100">{operation.pathTemplate}</code>
					<span class="text-xs text-slate-500">
						{operation.auth === "none" ? "No auth" : "Bearer attached by the server"}
						{operation.target ? " · " + operation.target : ""}
					</span>
				</div>
				<p class="mt-2 text-sm text-slate-700 dark:text-slate-200">{operation.detail}</p>
				{#if counterpart}
					<p class="mt-2 text-xs text-slate-500">
						Control plane counterpart · {counterpart.audience}
						<button type="button" class="block break-all text-left font-mono text-brand-600 hover:underline" onclick={() => { if (counterpart) onCompare(counterpart); }}>
							{counterpart.method} {counterpart.path}
						</button>
					</p>
				{:else}
					<p class="mt-2 text-xs text-slate-500">Execution plane only</p>
				{/if}
				{#if operation.jobStatuses.length}
					<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">
						Job statuses:
						{#each operation.jobStatuses as status (status)}
							<span class="mr-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono dark:bg-gray-800">{status}</span>
						{/each}
					</p>
				{/if}
				<ul class="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
					{#each operation.responses as note (note.status + note.meaning)}
						<li>
							<span class="font-mono font-semibold">{note.status}</span>
							{note.meaning}
						</li>
					{/each}
				</ul>
			</div>

			{#if operation.pathParams.length}
				<div class="grid gap-2 sm:grid-cols-2">
					{#each operation.pathParams as param (param.name)}
						<label class="block">
							<span class="text-xs font-medium text-slate-500">{param.label}</span>
							<input
								class="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-slate-100"
								value={pathParams[param.name] ?? ""}
								oninput={(event) => setParam(param.name, event.currentTarget.value)}
							/>
							<span class="mt-1 block text-xs text-slate-400">{param.hint}</span>
						</label>
					{/each}
				</div>
			{/if}

			{#if operation.presets.length}
				<div class="flex flex-wrap gap-1.5">
					{#each operation.presets as preset (preset.id)}
						<button
							type="button"
							class="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:border-brand-500 dark:border-gray-600 dark:text-slate-200"
							title={preset.hint}
							onclick={() => applyPreset(operation, preset.id)}
						>
							{preset.label}
						</button>
					{/each}
				</div>
				<p class="text-xs text-slate-400">Each preset mints a new id so you do not collide with a job you already sent.</p>
			{/if}

			{#if operation.bodyKind === "json"}
				<label class="block">
					<span class="text-xs font-medium text-slate-500">Request JSON</span>
					<textarea
						class="mt-1 h-64 w-full rounded-md border border-slate-300 bg-white p-2 font-mono text-xs leading-relaxed text-slate-900 dark:border-gray-600 dark:bg-gray-950 dark:text-slate-100"
						spellcheck="false"
						bind:value={bodyText}
						onkeydown={onBodyKeydown}
					></textarea>
				</label>
				{#if bodyError}
					<p class="text-sm text-red-600 dark:text-red-400">{bodyError}</p>
				{/if}
				{#if synthesisRequestNote}
					<p class="text-sm text-slate-600 dark:text-slate-300">{synthesisRequestNote}</p>
				{/if}
			{/if}

			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					class="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
					disabled={sending || polling}
					onclick={() => void send()}
				>
					{sending && !polling ? "Sending…" : "Send"}
				</button>
				{#if operation.terminalStatuses.length}
					{#if polling}
						<button
							type="button"
							class="rounded-md border border-slate-300 px-3 py-1.5 text-sm dark:border-gray-600"
							onclick={stopPoll}
						>
							Stop polling
						</button>
					{:else}
						<button
							type="button"
							class="rounded-md border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-gray-600"
							disabled={sending}
							onclick={() => void pollUntilTerminal()}
						>
							Poll until {operation.terminalStatuses.join(" / ")}
						</button>
					{/if}
				{/if}
				{#if operation.bodyKind === "json"}
					<button
						type="button"
						class="rounded-md px-2 py-1.5 text-sm text-slate-600 hover:underline dark:text-slate-300"
						onclick={formatBody}
					>
						Format JSON
					</button>
					<span class="text-xs text-slate-400">⌘/Ctrl + Enter sends</span>
				{/if}
			</div>

			{#if proxyError}
				<p class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
					{proxyError}
				</p>
			{/if}

			{#if pollLog.length}
				<ol class="flex flex-wrap gap-1.5 text-xs">
					{#each pollLog as sample, index (sample.at + index)}
						<li class="rounded bg-slate-100 px-1.5 py-0.5 font-mono dark:bg-gray-800">
							{sample.status}
							<span class="text-slate-400">HTTP {sample.http}</span>
						</li>
					{/each}
				</ol>
			{/if}

			{#if exchange}
				<div class="grid gap-3 lg:grid-cols-2">
					<div class="space-y-2">
						<div class="flex items-center justify-between gap-2">
							<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500">Request</h3>
							<button
								type="button"
								class="text-xs text-brand-600 hover:underline dark:text-brand-400"
								onclick={() => copyText("request", pretty({ method: exchange?.method, path: exchange?.path, body: exchange?.requestBody }))}
							>
								{copied === "request" ? "Copied" : "Copy"}
							</button>
						</div>
						<p class="font-mono text-xs text-slate-600 dark:text-slate-300">
							{exchange.method} {exchange.path}
						</p>
						<pre class="max-h-80 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-2 text-xs leading-relaxed dark:border-gray-700 dark:bg-gray-950">{pretty(exchange.requestBody)}</pre>
					</div>
					<div class="space-y-2">
						<div class="flex items-center justify-between gap-2">
							<h3 class="text-xs font-semibold uppercase tracking-wide text-slate-500">Response</h3>
							<button
								type="button"
								class="text-xs text-brand-600 hover:underline dark:text-brand-400"
								onclick={() => copyText("response", pretty(exchange?.responseBody))}
							>
								{copied === "response" ? "Copied" : "Copy"}
							</button>
						</div>
						<p class="flex flex-wrap items-center gap-2 text-xs">
							<span class="rounded px-1.5 py-0.5 font-mono font-semibold {statusTone(exchange.status)}">
								HTTP {exchange.status}
							</span>
							<span class="text-slate-500">{exchange.durationMs} ms</span>
							{#if operation.successStatuses.includes(exchange.status)}
								<span class="text-emerald-700 dark:text-emerald-300">Usual success for this method</span>
							{/if}
						</p>
						<pre class="max-h-80 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-2 text-xs leading-relaxed dark:border-gray-700 dark:bg-gray-950">{pretty(exchange.responseBody)}</pre>
					</div>
				</div>

				{#if responseJobIds.length === 1 && operation.followUpIds.length}
					<div class="flex flex-wrap items-center gap-1.5">
						<span class="text-xs text-slate-500">Continue with {responseJobIds[0]}</span>
						{#each operation.followUpIds as followId (followId)}
							{@const follow = getOperation(followId)}
							{#if follow}
								<button
									type="button"
									class="rounded-md border border-slate-200 px-2 py-1 text-xs text-brand-700 hover:border-brand-500 dark:border-gray-600 dark:text-brand-300"
									onclick={() => useJob(responseJobIds[0], follow.id)}
								>
									{follow.summary}
								</button>
							{/if}
						{/each}
					</div>
				{:else if responseJobIds.length > 1}
					<div class="space-y-1">
						<p class="text-xs font-medium text-slate-500">
							Open a job
							{#if operation.followUpIds[0]}
								{@const follow = getOperation(operation.followUpIds[0])}
								{#if follow}
									in {follow.summary}
								{/if}
							{/if}
						</p>
						<div class="flex flex-wrap gap-1.5">
							{#each responseJobIds as jobId (jobId)}
								<button
									type="button"
									class="rounded-md border border-slate-200 px-2 py-1 font-mono text-[11px] hover:border-brand-500 dark:border-gray-600"
									onclick={() => useJob(jobId, operation.followUpIds[0] ?? operation.id)}
								>
									{jobId}
								</button>
							{/each}
						</div>
					</div>
				{/if}
			{/if}
		</section>

		<aside class="rounded-lg border border-slate-200 dark:border-gray-700 xl:max-h-[calc(100vh-8rem)] xl:overflow-auto">
			<div class="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-gray-700">
				<h2 class="text-xs font-semibold uppercase tracking-wide text-slate-500">This session</h2>
				{#if history.length}
					<button
						type="button"
						class="text-xs text-slate-500 hover:underline"
						onclick={() => (history = [])}
					>
						Clear
					</button>
				{/if}
			</div>
			{#if history.length === 0}
				<p class="p-3 text-sm text-slate-500">Sends and polls show up here. They stay in this browser tab until you clear them.</p>
			{:else}
				<ul>
					{#each history as entry (entry.id)}
						<li class="border-b border-slate-100 dark:border-gray-800">
							<button
								type="button"
								class="block w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-gray-800/60"
								onclick={() => openHistory(entry)}
							>
								<span class="flex items-center gap-2">
									<span class="rounded px-1 font-mono text-[10px] font-semibold {statusTone(entry.status)}">
										{entry.status}
									</span>
									<span class="font-mono text-[10px] {methodTone(entry.method)} rounded px-1">{entry.method}</span>
									<span class="text-[11px] text-slate-400">{entry.durationMs} ms</span>
								</span>
								<span class="mt-1 block truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">{entry.path}</span>
								<span class="block text-[11px] text-slate-400">{new Date(entry.at).toLocaleTimeString()}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</aside>
	</div>
</div>

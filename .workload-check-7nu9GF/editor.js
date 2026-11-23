import 'svelte/internal/disclose-version';
import * as $ from 'svelte/internal/client';
import { onMount } from "svelte";

var root_1 = $.from_html(`<p class="text-sm text-slate-500">Loading planning scenario…</p>`);
var root_3 = $.from_html(`<input class="form-input w-full" type="number" readonly=""/> <span class="mt-1 block text-xs text-slate-500">Calculated from the daily schedule in Advanced.</span>`, 1);
var root_4 = $.from_html(`<input class="form-input w-full" type="number" min="0" step="any" required/>`);
var root_5 = $.from_html(`<label class="text-sm"><span class="block font-medium mb-1">Requests per day</span> <input class="form-input w-full" type="number" min="0" step="any" required/></label> <label class="text-sm"><span class="block font-medium mb-1">Active days per month</span> <input class="form-input w-full" type="number" min="1" max="31" step="any" required/></label>`, 1);
var root_6 = $.from_html(`<p class="text-sm text-emerald-600"> </p>`);
var root_7 = $.from_html(`<p class="text-sm text-red-600" role="alert"> </p>`);
var root_8 = $.from_html(`<p class="mt-3 text-xs text-slate-500">You can view this scenario, but preset.update is required to edit it.</p>`);
var root_2 = $.from_html(`<form class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><fieldset class="contents"><label class="text-sm"><span class="block font-medium mb-1">Requests per month</span> <!></label> <label class="text-sm"><span class="block font-medium mb-1">Average input tokens per request</span> <input class="form-input w-full" type="number" min="0" step="any" required/></label> <label class="text-sm"><span class="block font-medium mb-1">Average output tokens per request</span> <input class="form-input w-full" type="number" min="0" step="any" required/></label> <details class="sm:col-span-2 lg:col-span-3"><summary class="cursor-pointer text-sm font-medium">Advanced</summary> <div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><label class="text-sm"><span class="block font-medium mb-1">Request period</span> <select class="form-input w-full"><option>Per month</option><option>Per day</option></select></label> <!> <label class="text-sm"><span class="block font-medium mb-1">Scenario name</span> <input class="form-input w-full" maxlength="120"/></label> <label class="text-sm sm:col-span-2 lg:col-span-3"><span class="block font-medium mb-1">Assumptions (optional, one per line)</span> <textarea class="form-input w-full min-h-20"></textarea></label></div></details> <div class="sm:col-span-2 lg:col-span-3 flex items-center gap-3"><button class="btn btn--primary text-sm" type="submit"> </button> <!> <!></div></fieldset></form> <!>`, 1);
var root = $.from_html(`<section id="workload-planning" class="card p-5 lg:col-span-2 scroll-mt-24"><h2 class="text-base font-semibold text-slate-900 dark:text-white mb-1">Workload planning</h2> <p class="text-sm text-slate-500 dark:text-slate-400 mb-4">Estimate model spend using your expected request volume and average token usage.</p> <!></section>`);

export default function WorkloadProfileEditor($$anchor, $$props) {
	$.push($$props, true);

	let readOnly = $.prop($$props, 'readOnly', 3, false);
	let name = $.state("Base workload");
	let requestsPerPeriod = $.state(10000);
	let requestPeriod = $.state("month");
	let inputTokensPerRequest = $.state(1000);
	let outputTokensPerRequest = $.state(250);
	let daysPerMonth = $.state(30);

	const requestsPerMonth = $.derived(() => $.get(requestPeriod) === "day"
		? $.get(requestsPerPeriod) * $.get(daysPerMonth)
		: $.get(requestsPerPeriod));

	let section;

	onMount(() => {
		if (window.location.hash === "#workload-planning") section.scrollIntoView();
	});

	function changeRequestPeriod(event) {
		const period = event.currentTarget.value;

		if (period === $.get(requestPeriod)) return;

		$.set(
			requestsPerPeriod,
			period === "day"
				? $.get(requestsPerMonth) / $.get(daysPerMonth)
				: $.get(requestsPerMonth),
			true
		);

		$.set(requestPeriod, period, true);
	}

	let assumptions = $.state("");
	let loading = $.state(true);
	let saving = $.state(false);
	let message = $.state(null);
	let error = $.state(null);

	$.user_effect(() => {
		void load();
	});

	async function load() {
		$.set(loading, true);
		$.set(error, null);

		try {
			const params = new URLSearchParams({ workspaceId: $$props.workspaceId });
			const response = await fetch(`/api/orgs/${$$props.orgId}/finops/workload-profiles?${params}`);
			const data = await response.json();

			if (!response.ok) throw new Error(data.error ?? "Failed to load workload profile");

			if (data.profile) {
				const base = data.profile.scenarios.base;

				$.set(name, data.profile.name, true);
				$.set(requestsPerPeriod, base.requestsPerPeriod, true);
				$.set(requestPeriod, base.requestPeriod, true);
				$.set(inputTokensPerRequest, base.inputTokensPerRequest, true);
				$.set(outputTokensPerRequest, base.outputTokensPerRequest, true);
				$.set(daysPerMonth, base.daysPerMonth, true);
				$.set(assumptions, (data.profile.assumptions ?? []).join("\n"), true);
			}
		} catch(err) {
			$.set(error, err instanceof Error ? err.message : "Failed to load workload profile", true);
		} finally {
			$.set(loading, false);
		}
	}

	async function save(event) {
		event.preventDefault();
		$.set(saving, true);
		$.set(error, null);
		$.set(message, null);

		try {
			const response = await fetch(`/api/orgs/${$$props.orgId}/finops/workload-profiles`, {
				method: "PUT",
				headers: { "content-type": "application/json" },

				body: JSON.stringify({
					scope: "workspace",
					workspaceId: $$props.workspaceId,
					name: $.get(name).trim() || "Base workload",

					scenarios: {
						base: {
							requestsPerPeriod: $.get(requestsPerPeriod),
							requestPeriod: $.get(requestPeriod),
							inputTokensPerRequest: $.get(inputTokensPerRequest),
							outputTokensPerRequest: $.get(outputTokensPerRequest),
							daysPerMonth: $.get(daysPerMonth)
						}
					},

					assumptions: $.get(assumptions).split("\n").map((value) => value.trim()).filter(Boolean)
				})
			});

			const data = await response.json().catch(() => ({}));

			if (!response.ok) throw new Error(data.error ?? "Failed to save workload profile");

			$.set(message, "Planning scenario saved.");
		} catch(err) {
			$.set(error, err instanceof Error ? err.message : "Failed to save workload profile", true);
		} finally {
			$.set(saving, false);
		}
	}

	var section_1 = root();
	var node = $.sibling($.child(section_1), 4);

	{
		var consequent = ($$anchor) => {
			var p = root_1();

			$.append($$anchor, p);
		};

		var alternate_1 = ($$anchor) => {
			var fragment = root_2();
			var form = $.first_child(fragment);
			var fieldset = $.child(form);
			var label = $.child(fieldset);
			var node_1 = $.sibling($.child(label), 2);

			{
				var consequent_1 = ($$anchor) => {
					var fragment_1 = root_3();
					var input = $.first_child(fragment_1);

					$.remove_input_defaults(input);
					$.next(2);
					$.template_effect(() => $.set_value(input, $.get(requestsPerMonth)));
					$.append($$anchor, fragment_1);
				};

				var alternate = ($$anchor) => {
					var input_1 = root_4();

					$.remove_input_defaults(input_1);
					$.bind_value(input_1, () => $.get(requestsPerPeriod), ($$value) => $.set(requestsPerPeriod, $$value));
					$.append($$anchor, input_1);
				};

				$.if(node_1, ($$render) => {
					if ($.get(requestPeriod) === "day") $$render(consequent_1); else $$render(alternate, false);
				});
			}

			$.reset(label);

			var label_1 = $.sibling(label, 2);
			var input_2 = $.sibling($.child(label_1), 2);

			$.remove_input_defaults(input_2);
			$.reset(label_1);

			var label_2 = $.sibling(label_1, 2);
			var input_3 = $.sibling($.child(label_2), 2);

			$.remove_input_defaults(input_3);
			$.reset(label_2);

			var details = $.sibling(label_2, 2);
			var div = $.sibling($.child(details), 2);
			var label_3 = $.child(div);
			var select = $.sibling($.child(label_3), 2);

			select.__change = changeRequestPeriod;

			var option = $.child(select);

			option.value = option.__value = 'month';

			var option_1 = $.sibling(option);

			option_1.value = option_1.__value = 'day';
			$.reset(select);

			var select_value;

			$.init_select(select);
			$.reset(label_3);

			var node_2 = $.sibling(label_3, 2);

			{
				var consequent_2 = ($$anchor) => {
					var fragment_2 = root_5();
					var label_4 = $.first_child(fragment_2);
					var input_4 = $.sibling($.child(label_4), 2);

					$.remove_input_defaults(input_4);
					$.reset(label_4);

					var label_5 = $.sibling(label_4, 2);
					var input_5 = $.sibling($.child(label_5), 2);

					$.remove_input_defaults(input_5);
					$.reset(label_5);
					$.bind_value(input_4, () => $.get(requestsPerPeriod), ($$value) => $.set(requestsPerPeriod, $$value));
					$.bind_value(input_5, () => $.get(daysPerMonth), ($$value) => $.set(daysPerMonth, $$value));
					$.append($$anchor, fragment_2);
				};

				$.if(node_2, ($$render) => {
					if ($.get(requestPeriod) === "day") $$render(consequent_2);
				});
			}

			var label_6 = $.sibling(node_2, 2);
			var input_6 = $.sibling($.child(label_6), 2);

			$.remove_input_defaults(input_6);
			$.reset(label_6);

			var label_7 = $.sibling(label_6, 2);
			var textarea = $.sibling($.child(label_7), 2);

			$.remove_textarea_child(textarea);
			$.reset(label_7);
			$.reset(div);
			$.reset(details);

			var div_1 = $.sibling(details, 2);
			var button = $.child(div_1);
			var text = $.child(button, true);

			$.reset(button);

			var node_3 = $.sibling(button, 2);

			{
				var consequent_3 = ($$anchor) => {
					var p_1 = root_6();
					var text_1 = $.child(p_1, true);

					$.reset(p_1);
					$.template_effect(() => $.set_text(text_1, $.get(message)));
					$.append($$anchor, p_1);
				};

				$.if(node_3, ($$render) => {
					if ($.get(message)) $$render(consequent_3);
				});
			}

			var node_4 = $.sibling(node_3, 2);

			{
				var consequent_4 = ($$anchor) => {
					var p_2 = root_7();
					var text_2 = $.child(p_2, true);

					$.reset(p_2);
					$.template_effect(() => $.set_text(text_2, $.get(error)));
					$.append($$anchor, p_2);
				};

				$.if(node_4, ($$render) => {
					if ($.get(error)) $$render(consequent_4);
				});
			}

			$.reset(div_1);
			$.reset(fieldset);
			$.reset(form);

			var node_5 = $.sibling(form, 2);

			{
				var consequent_5 = ($$anchor) => {
					var p_3 = root_8();

					$.append($$anchor, p_3);
				};

				$.if(node_5, ($$render) => {
					if (readOnly()) $$render(consequent_5);
				});
			}

			$.template_effect(() => {
				fieldset.disabled = readOnly();

				if (select_value !== (select_value = $.get(requestPeriod))) {
					(
						select.value = (select.__value = $.get(requestPeriod)) ?? '',
						$.select_option(select, $.get(requestPeriod))
					);
				}

				button.disabled = $.get(saving);
				$.set_text(text, $.get(saving) ? "Saving…" : "Save planning scenario");
			});

			$.event('submit', form, save);

			$.event(
				'invalid',
				form,
				(event) => {
					const field = event.target;
					const advanced = field.closest("details");

					if (advanced) advanced.open = true;
				},
				true
			);

			$.bind_value(input_2, () => $.get(inputTokensPerRequest), ($$value) => $.set(inputTokensPerRequest, $$value));
			$.bind_value(input_3, () => $.get(outputTokensPerRequest), ($$value) => $.set(outputTokensPerRequest, $$value));
			$.bind_value(input_6, () => $.get(name), ($$value) => $.set(name, $$value));
			$.bind_value(textarea, () => $.get(assumptions), ($$value) => $.set(assumptions, $$value));
			$.append($$anchor, fragment);
		};

		$.if(node, ($$render) => {
			if ($.get(loading)) $$render(consequent); else $$render(alternate_1, false);
		});
	}

	$.reset(section_1);
	$.bind_this(section_1, ($$value) => section = $$value, () => section);
	$.append($$anchor, section_1);
	$.pop();
}

$.delegate(['change']);
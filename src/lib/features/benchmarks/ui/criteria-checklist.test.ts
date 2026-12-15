import { describe, expect, it } from "vitest";
import { criteriaChecklist } from "./criteria-checklist";

describe("criteriaChecklist", () => {
	it("reads each criterion's verdict and reason from the judge evidence", () => {
		const evidence = {
			prompt_template_id: "rag-claim-v1",
			metrics: {
				rubric_score: {
					score: 0.5,
					verdicts: [
						{ criterion: "Compares three vendors", met: true, reason: "Covers HubSpot, Salesforce and Pipedrive" },
						{ criterion: "Cites every price", met: false, reason: " " },
						{ criterion: "Bad row", met: "yes" },
					],
				},
			},
		};
		expect(criteriaChecklist(evidence)).toEqual({
			scored: true,
			met: 1,
			total: 2,
			verdicts: [
				{ criterion: "Compares three vendors", met: true, reason: "Covers HubSpot, Salesforce and Pipedrive" },
				{ criterion: "Cites every price", met: false },
			],
		});
	});

	it("says why an answer was not scored", () => {
		expect(criteriaChecklist({ metrics: { rubric_score: { verdict: "not_scored", reason: "missing answer" } } })).toEqual({
			scored: false,
			reason: "missing answer",
		});
	});

	it("is null when the run did not score criteria", () => {
		expect(criteriaChecklist(undefined)).toBeNull();
		expect(criteriaChecklist({ scores: { accuracy: 1 } })).toBeNull();
		expect(criteriaChecklist({ metrics: { faithfulness: { score: 1, verdicts: [] } } })).toBeNull();
		expect(criteriaChecklist({ metrics: { rubric_score: { verdicts: [] } } })).toBeNull();
	});
});

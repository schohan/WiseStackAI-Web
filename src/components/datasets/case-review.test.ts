import { describe, expect, it } from "vitest";
import { caseReview } from "./case-review";

const qaCase = {
	id: "c1",
	kind: "rag",
	input: "How long do refunds take?",
	context: ["Shipping is free.", "Refunds take 14 days.", "Support is 24/7."],
	referenceContexts: ["Refunds take 14 days."],
	reference: "14 days.",
	expected: { type: "equals", value: "14 days." },
	answerable: true,
	questionType: "lookup",
};

describe("caseReview", () => {
	it("numbers Q&A chunks and marks the answer chunk", () => {
		const view = caseReview(qaCase, "document_qa");
		expect(view?.kind).toBe("qa");
		if (view?.kind !== "qa") return;
		expect(view.review.chunks.map((chunk) => [chunk.number, chunk.answer])).toEqual([
			[1, false],
			[2, true],
			[3, false],
		]);
		expect(view.review).toMatchObject({ question: "How long do refunds take?", answerable: true, reference: "14 days." });
		expect(view.covered).toContain("expected");
	});

	it("shows logged chunks and answer for production logs, without a reference", () => {
		const view = caseReview(
			{
				kind: "rag",
				input: "Refunds?",
				context: ["Refunds take 14 days."],
				expected: { type: "equals", value: "Refunds?" },
				observation: { retrievedContexts: ["Refunds take 14 days."], response: "Two weeks." },
			},
			"document_qa",
		);
		if (view?.kind !== "qa") throw new Error("expected a Q&A view");
		expect(view.review.reference).toBeNull();
		expect(view.review.loggedAnswer).toBe("Two weeks.");
		expect(view.review.chunks[0].answer).toBe(false);
	});

	it("lists extraction fields beside the document", () => {
		const view = caseReview(
			{ input: "ACME\nTOTAL 12.50", expected: { type: "equals", value: { total: "12.50", items: ["tea", { name: "cake", price: 3 }] } } },
			"field_extraction",
			[
				{ name: "total", type: "money" },
				{ name: "items", type: "list" },
				{ name: "date", type: "date" },
			],
		);
		if (view?.kind !== "extraction") throw new Error("expected an extraction view");
		expect(view.review.document).toBe("ACME\nTOTAL 12.50");
		expect(view.review.fields).toEqual([
			{ name: "total", type: "money", expected: "12.50" },
			{ name: "items", type: "list", expected: "tea\ncake · 3" },
			{ name: "date", type: "date", expected: "Not scored" },
		]);
	});

	it("shows the image beside an image question and an extraction case", () => {
		const file = { fileId: "6b0c7f93b3baa4de8e21d4fa", name: "r.png", mimeType: "image/png" };
		const image = caseReview(
			{ input: "Which card paid?", reference: "Amex 3007", expected: { type: "equals", value: "Amex 3007" }, files: [file] },
			"question_answering",
		);
		if (image?.kind !== "image") throw new Error("expected an image view");
		expect(image.review).toEqual({ files: [file], question: "Which card paid?", reference: "Amex 3007" });
		expect(image.covered).toContain("expected");
		const extraction = caseReview(
			{ input: "Extract fields", files: [file], expected: { type: "equals", value: { total: "$1" } } },
			"field_extraction",
			[{ name: "total", type: "money" }],
		);
		if (extraction?.kind !== "extraction") throw new Error("expected an extraction view");
		expect(extraction.review.files).toEqual([file]);
		expect(caseReview({ input: "No image" }, "question_answering")).toBeNull();
	});

	it("shows the image view for any task type whose case sends an image", () => {
		const file = { fileId: "6b0c7f93b3baa4de8e21d4fa", name: "dent.png", mimeType: "image/png" };
		const view = caseReview({ input: "How bad is the damage?", files: [file], expectedLabels: { severity: "minor" } }, "classification");
		if (view?.kind !== "image") throw new Error("expected an image view");
		expect(view.review.question).toBe("How bad is the damage?");
	});

	it("falls back to the generic view for other task types or incomplete cases", () => {
		expect(caseReview(qaCase, "chat_agent")).toBeNull();
		expect(caseReview({ input: "Hi", kind: "rag" }, "document_qa")).toBeNull();
		expect(caseReview({ input: "doc", expected: { type: "equals", value: "x" } }, "field_extraction", [{ name: "a", type: "text" }])).toBeNull();
	});
});

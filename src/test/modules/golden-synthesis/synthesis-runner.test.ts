import { ObjectId } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { ChatError } from "../../../lib/modules/inference/chat-completion";
import type { GoldenSynthesisJobDocument } from "../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema";
import {
  SynthesisError,
  runSynthesis,
  type Complete,
  type SourceDocument,
  type SynthesisDeps,
} from "../../../lib/features/golden-synthesis/workflows/synthesis/synthesis-runner";

type Job = Parameters<typeof runSynthesis>[0];

function job(patch: Partial<GoldenSynthesisJobDocument>): Job {
  return {
    _id: new ObjectId(),
    mode: "from_contexts",
    options: {
      maxGoldensPerContext: 2,
      includeExpectedOutput: true,
      singleTurn: true,
      contextChunks: 6,
      unanswerableShare: 0.15,
      multiHopShare: 0.2,
    },
    ...patch,
  } as Job;
}

function deps(patch: Partial<SynthesisDeps> = {}): SynthesisDeps & { progress: number[] } {
  const progress: number[] = [];
  return {
    readDocument: async () => Buffer.from(""),
    onProgress: async (_status, value) => void progress.push(value),
    signal: new AbortController().signal,
    progress,
    ...patch,
  };
}

/** A model that answers with each reply in turn and records the prompts. */
function model(...replies: Array<string | Error>): Complete & { prompts: string[]; options: unknown[] } {
  const prompts: string[] = [];
  const options: unknown[] = [];
  const complete = vi.fn(async (prompt: string, opts: unknown) => {
    prompts.push(prompt);
    options.push(opts);
    const reply = replies[Math.min(prompts.length - 1, replies.length - 1)]!;
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return Object.assign(complete, { prompts, options });
}

describe("runSynthesis, live", () => {
  it("builds Q&A drafts from a document, with distractors and the question mix", async () => {
    const text = Array.from({ length: 8 }, (_, i) => `Section ${i}. ` + "Detail sentence. ".repeat(50)).join("\n\n");
    const rows = Array.from({ length: 5 }, (_, i) => ({ input: `Q${i}?`, expected_output: `A${i}.` }));
    const complete = model(JSON.stringify(rows));
    const result = await runSynthesis(
      job({
        mode: "from_documents",
        options: { maxGoldensPerContext: 5, includeExpectedOutput: true, singleTurn: true, contextChunks: 5, unanswerableShare: 0.2, multiHopShare: 0.2 },
      }),
      [{ id: "d1", name: "guide.txt", mimeType: "text/plain" }],
      deps({ complete, readDocument: async () => Buffer.from(text) }),
    );

    const drafts = "draftSamples" in result ? result.draftSamples : [];
    expect(drafts).toHaveLength(5);
    expect(drafts.filter((d) => d.questionType === "unanswerable")).toHaveLength(1);
    expect(drafts.filter((d) => d.questionType === "multi_hop")).toHaveLength(1);
    for (const draft of drafts) {
      expect(draft.context).toHaveLength(5);
      const answers: Record<string, number> = { lookup: 1, multi_hop: 2, unanswerable: 0 };
      expect(draft.answerChunks).toHaveLength(answers[draft.questionType!]!);
      expect(draft.answerable).toBe(draft.questionType !== "unanswerable");
      expect(draft.sourceFile).toBe("guide.txt");
    }
    expect(drafts.find((d) => d.questionType === "unanswerable")!.expectedOutput).toBe(
      "The provided context does not contain the answer.",
    );
    expect(complete.prompts[0]).toContain("Tasks:");
  });

  it("drafts goldens from pasted contexts without a source file", async () => {
    const complete = model(JSON.stringify([{ input: "How long?", expected_output: "14 days." }]));
    const result = await runSynthesis(job({ contexts: [["Refunds take 14 days."]] }), [], deps({ complete }));
    expect(result).toEqual({ draftSamples: [{ input: "How long?", expectedOutput: "14 days.", context: ["Refunds take 14 days."] }] });
    expect(complete.prompts[0]).toContain("Refunds take 14 days.");
  });

  it("asks again after a bad reply or a retryable error, then returns cases", async () => {
    const complete = model("no json", new ChatError("busy", 429), JSON.stringify({ cases: [{ input: "A", expected: "1" }] }));
    const result = await runSynthesis(job({ mode: "draft_cases", casePrompt: "Ask about rivers", caseCount: 2 }), [], deps({ complete }));
    expect(result).toEqual({ draftSamples: [{ input: "A", expectedOutput: "1" }] });
    expect(complete.prompts).toHaveLength(3);
    expect(complete.options[0]).toMatchObject({ temperature: 0.7 });
  });

  it("fails at once on a permanent provider error, and after three bad replies", async () => {
    const rejected = model(new ChatError("bad key", 401));
    await expect(runSynthesis(job({ mode: "draft_criteria", criteriaDescription: "Cites prices." }), [], deps({ complete: rejected }))).rejects.toThrow("bad key");
    expect(rejected.prompts).toHaveLength(1);

    const thin = model(JSON.stringify({ criteria: ["Only one"] }));
    await expect(runSynthesis(job({ mode: "draft_criteria", criteriaDescription: "Cites prices." }), [], deps({ complete: thin }))).rejects.toThrow("too few criteria");
    expect(thin.prompts).toHaveLength(3);
  });

  it("sends each image and keeps a case whose reply can't be read, with empty fields", async () => {
    const complete = model('{"total": "$4.00"}', "unreadable", "unreadable", "unreadable");
    const images: SourceDocument[] = [
      { id: "f1", name: "r1.png", mimeType: "image/png" },
      { id: "f2", name: "r2.jpg", mimeType: "image/jpeg" },
    ];
    const run = deps({ complete, readDocument: async (doc) => Buffer.from(doc.id) });
    const result = await runSynthesis(
      job({ mode: "from_images", fieldSchema: [{ name: "total", type: "money" }], extractionPrompt: "Read the receipt." }),
      images,
      run,
    );
    expect(result).toEqual({
      draftSamples: [
        { input: "Read the receipt.", expectedOutput: "", sourceFile: "r1.png", documentId: "f1", extractedFields: { total: "$4.00" } },
        { input: "Read the receipt.", expectedOutput: "", sourceFile: "r2.jpg", documentId: "f2", extractedFields: {}, unread: true },
      ],
    });
    expect(complete.options[0]).toMatchObject({
      temperature: 0,
      attachments: [{ type: "image_url", image_url: { url: `data:image/png;base64,${Buffer.from("f1").toString("base64")}` } }],
    });
    expect(run.progress.at(-1)).toBeCloseTo(0.95);
  });

  it("reads up to 4 images at once, keeps their order, and goes on when some fail", async () => {
    const images: SourceDocument[] = Array.from({ length: 9 }, (_, i) => ({ id: `f${i}`, name: `r${i}.png`, mimeType: "image/png" }));
    let running = 0;
    let most = 0;
    const complete: Complete = async (_prompt, { attachments }) => {
      most = Math.max(most, ++running);
      const id = Buffer.from(JSON.stringify(attachments).split("base64,")[1]!.split('"')[0]!, "base64").toString();
      // Later images answer first.
      await new Promise((resolve) => setTimeout(resolve, 20 - 2 * Number(id.slice(1))));
      running -= 1;
      if (id === "f2") throw new ChatError("too large", 400);
      return JSON.stringify({ total: id });
    };
    const readDocument = async (doc: SourceDocument) => (doc.id === "f5" ? Promise.reject(new Error("gone")) : Buffer.from(doc.id));
    const result = await runSynthesis(job({ mode: "from_images", fieldSchema: [{ name: "total", type: "text" }] }), images, deps({ complete, readDocument }));
    const drafts = "draftSamples" in result ? result.draftSamples : [];
    expect(most).toBe(4);
    expect(drafts.map((draft) => draft.documentId)).toEqual(images.map((image) => image.id));
    expect(drafts.filter((draft) => draft.unread).map((draft) => draft.documentId)).toEqual(["f2", "f5"]);
    expect(drafts[8]!.extractedFields).toEqual({ total: "f8" });
  });

  it("fails an image batch only when no image could be read, with the provider's reason", async () => {
    const images: SourceDocument[] = [{ id: "f1", name: "a.png", mimeType: "image/png" }, { id: "f2", name: "b.png", mimeType: "image/png" }];
    const batch = job({ mode: "from_images", fieldSchema: [{ name: "total", type: "text" }] });
    await expect(runSynthesis(batch, images, deps({ complete: model("no json") }))).rejects.toThrow("couldn't read any of these images");
    await expect(runSynthesis(batch, images, deps({ complete: model(new ChatError("bad key", 401)) }))).rejects.toThrow("bad key");
  });

  it("fails with the document's name when it holds no text or can't be read", async () => {
    const documents = [{ id: "d1", name: "blank.txt", mimeType: "text/plain" }];
    await expect(
      runSynthesis(job({ mode: "from_documents" }), documents, deps({ complete: model("[]"), readDocument: async () => Buffer.from("  ") })),
    ).rejects.toThrow(new SynthesisError("No text could be read from blank.txt"));
    await expect(
      runSynthesis(job({ mode: "from_documents" }), documents, deps({ complete: model("[]"), readDocument: async () => Promise.reject(new Error("gone")) })),
    ).rejects.toThrow("Could not read blank.txt");
  });
});

describe("runSynthesis, mock", () => {
  it("drafts each mode without calling a model", async () => {
    expect(await runSynthesis(job({ mode: "draft_criteria", criteriaDescription: "Cites prices." }), [], deps())).toEqual({
      draftCriteria: ["Meets this requirement: Cites prices", "Answers the question that was asked", "Contains no claims that contradict the sources it gives"],
    });
    const contexts = await runSynthesis(job({ contexts: [["Refunds take 14 days."], ["Returns need a receipt."]] }), [], deps());
    expect("draftSamples" in contexts && contexts.draftSamples.map((d) => d.sourceFile)).toEqual(["context-1", "context-1", "context-2", "context-2"]);

    const documents = await runSynthesis(job({ mode: "from_documents" }), [{ id: "d1", name: "faq.md", mimeType: "text/markdown" }], deps());
    const drafts = "draftSamples" in documents ? documents.draftSamples : [];
    expect(drafts).toHaveLength(2);
    expect(drafts[0]!.input).toMatch(/^\((lookup|multi_hop|unanswerable)\) What does faq\.md say in section \d/);
  });

  it("stops when the job is cancelled", async () => {
    const controller = new AbortController();
    const pending = runSynthesis(job({ contexts: [["x"]] }), [], deps({ signal: controller.signal }));
    controller.abort("cancelled");
    await expect(pending).rejects.toBe("cancelled");
  });

  it("refuses a job with nothing to draft from", async () => {
    await expect(runSynthesis(job({ contexts: [] }), [], deps())).rejects.toThrow("No contexts or documents provided");
    await expect(runSynthesis(job({ mode: "from_images", fieldSchema: [] }), [], deps())).rejects.toThrow("field schema");
  });
});

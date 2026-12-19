import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hasNoExpectedAnswer, readDatasetFile } from "./dataset-rows";

const csv = (text: string) => readDatasetFile(text, "csv").samples;
const pairs = (text: string) => csv(text).map((sample) => [sample.input, "value" in sample.expected ? sample.expected.value : null]);

describe("reading a CSV", () => {
  it("keeps commas, line breaks and doubled quotes inside quoted cells", () => {
    expect(pairs('input,expectedOutput\n"Hello, can you help?","Yes, of course"\n"line one\nline two","She said ""hi"""\n')).toEqual([
      ["Hello, can you help?", "Yes, of course"],
      ["line one\nline two", 'She said "hi"'],
    ]);
  });

  it("reads Windows line endings, a byte-order mark and blank lines", () => {
    expect(pairs("\uFEFFinput,expectedOutput\r\nHi,Hello\r\n\r\n")).toEqual([["Hi", "Hello"]]);
  });

  it("finds columns however they are capitalised, in any order, and keeps id, kind and tags", () => {
    const [sample] = csv('Expected Output,INPUT,id,kind,tags\nHello,Hi,greet-1,chat,"tone;short"\n');
    expect(sample).toMatchObject({ id: "greet-1", kind: "chat", input: "Hi", expected: { value: "Hello" }, tags: ["tone", "short"] });
  });

  it("allows a space before a quote and a quote inside plain text", () => {
    expect(pairs('input,expectedOutput\nA 5" pipe, "Fits, yes"\n')).toEqual([['A 5" pipe', "Fits, yes"]]);
  });

  it("keeps an answer written as JSON", () => {
    expect(pairs('input,expectedOutput\nTotal?,"{""total"": 5}"\n')).toEqual([["Total?", '{"total": 5}']]);
  });

  it("names the row and the fix when the columns don't line up", () => {
    expect(() => csv("input,expectedOutput\nHi,Hello\nHello, there,Yes\n")).toThrow(
      "CSV row 3: expected 2 columns, found 3. Put text that contains a comma in double quotes.",
    );
    expect(() => csv('input,expectedOutput\n"Hi,Hello\n')).toThrow("CSV row 2: a double quote is opened but never closed");
    expect(() => csv("input,input,expectedOutput\na,b,c\n")).toThrow('two "input" columns');
  });

  it("says which columns are needed and which are there", () => {
    expect(() => csv("prompt,completion\nHi,Hello\n")).toThrow('Each record needs "input" and "expectedOutput". This file has: prompt, completion.');
    expect(() => csv("input;expectedOutput\nHi;Hello\n")).toThrow("Separate columns with commas.");
    expect(() => csv("input,expected\nHi,Hello\n")).toThrow('needs "input" and "expectedOutput"');
  });
});

describe("reading JSON and JSONL", () => {
  it("reads plain input and expectedOutput rows", () => {
    const rows = [{ input: "Hi", expectedOutput: "Hello" }, { input: "2+2", expectedOutput: 4 }, { input: "Total?", expectedOutput: { total: 5 } }];
    const { samples } = readDatasetFile(JSON.stringify(rows), "json");
    expect(samples.map((sample) => sample.expected)).toEqual([
      { type: "equals", value: "Hello" },
      { type: "equals", value: 4 },
      { type: "equals", value: { total: 5 } },
    ]);
    expect(readDatasetFile(rows.map((row) => JSON.stringify(row)).join("\n"), "jsonl").samples).toEqual(samples);
  });

  it("never uses the question as the expected answer", () => {
    const { samples } = readDatasetFile('[{"input":"Hi","expectedOutput":""},{"input":"Yo","expectedOutput":"Hey"}]', "json");
    expect(samples[0]!.expected).toEqual({ type: "contains", value: [] });
    expect(samples.map(hasNoExpectedAnswer)).toEqual([true, false]);
  });

  it("explains a file that isn't a list, isn't JSON, or repeats an id", () => {
    expect(() => readDatasetFile('{"samples":[]}', "json")).toThrow("must be a list of records");
    expect(() => readDatasetFile("[{", "json")).toThrow("This isn't valid JSON");
    expect(() => readDatasetFile("[]", "json")).toThrow("at least one");
    expect(() => readDatasetFile('[{"id":"a","input":"1","expectedOutput":"1"},{"id":"a","input":"2","expectedOutput":"2"}]', "json")).toThrow(
      'JSON row 2: duplicate id "a"',
    );
  });
});

describe("logged requests", () => {
  const logs = 'query,retrieved_chunks,answer\n"Refunds?","Refunds take 14 days.|Shipping is free, always.",14 days\n';

  it("recognises them, unless the person says otherwise", () => {
    const read = readDatasetFile(logs, "csv");
    expect(read.productionLogs).toBe(true);
    expect(read.samples[0]!.context).toEqual(["Refunds take 14 days.", "Shipping is free, always."]);
    expect(readDatasetFile(logs, "csv", "cases").productionLogs).toBe(false);
  });

  it("doesn't mistake a file with reference answers for logs", () => {
    const file = '[{"question":"Refunds?","contexts":["14 days"],"ground_truth":"14 days"}]';
    expect(readDatasetFile(file, "json").productionLogs).toBe(false);
  });
});

describe("files we offer for download", () => {
  const folder = "public/samples/golden-datasets";
  it.each(readdirSync(folder))("%s can be uploaded as it is", (name) => {
    const { samples } = readDatasetFile(readFileSync(`${folder}/${name}`, "utf8"), name.endsWith(".csv") ? "csv" : "json");
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.some(hasNoExpectedAnswer)).toBe(false);
    expect(samples.every((sample) => typeof sample.input === "string" && !sample.input.startsWith('"'))).toBe(true);
  });
});

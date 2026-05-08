import { describe, expect, it } from "vitest";
import {
  parseToolCallPayload,
  parseToolResultPayload,
  parseTraceEvent,
  safeParseTraceEvent,
} from "../index";

describe("TraceEvent envelope", () => {
  it("accepts a minimal tool_call event", () => {
    const evt = parseTraceEvent({
      run_id: "r",
      event_type: "tool_call",
      timestamp: "2026-05-07T19:30:00Z",
    });
    expect(evt.event_type).toBe("tool_call");
  });

  it("rejects unknown event_type", () => {
    const r = safeParseTraceEvent({
      run_id: "r",
      event_type: "wat",
      timestamp: "2026-05-07T19:30:00Z",
    });
    expect(r.success).toBe(false);
  });

  it("rejects malformed timestamp", () => {
    const r = safeParseTraceEvent({
      run_id: "r",
      event_type: "tool_call",
      timestamp: "yesterday",
    });
    expect(r.success).toBe(false);
  });
});

describe("ToolCallPayload", () => {
  it("validates a typical call", () => {
    const out = parseToolCallPayload({
      tool_name: "search",
      arguments: { q: "wisestack" },
      call_id: "c_1",
    });
    expect(out.tool_name).toBe("search");
  });

  it("rejects empty tool_name", () => {
    expect(() => parseToolCallPayload({ tool_name: "", arguments: {} })).toThrow();
  });
});

describe("ToolResultPayload", () => {
  it("validates a typical result", () => {
    const out = parseToolResultPayload({
      tool_name: "search",
      result: { hits: 3 },
      success: true,
      duration_ms: 12.5,
      call_id: "c_1",
    });
    expect(out.success).toBe(true);
  });

  it("rejects negative duration", () => {
    expect(() =>
      parseToolResultPayload({
        tool_name: "search",
        result: {},
        duration_ms: -1,
      }),
    ).toThrow();
  });
});

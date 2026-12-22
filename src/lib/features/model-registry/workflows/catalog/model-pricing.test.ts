import { describe, expect, it } from "vitest";
import { blendedPrice, hasKnownPrice, sumCosts } from "./model-pricing";

const router = { input1kTokens: -1000, output1kTokens: -1000 };

describe("known prices", () => {
  it("counts free as a price, and a router's or a missing one as unknown", () => {
    expect(hasKnownPrice({ input1kTokens: 0, output1kTokens: 0 })).toBe(true);
    expect(hasKnownPrice(router)).toBe(false);
    expect(hasKnownPrice({ input1kTokens: 0.1, output1kTokens: -1000 })).toBe(false);
    expect(hasKnownPrice({ input1kTokens: 0.001 })).toBe(false);
    expect(hasKnownPrice(undefined)).toBe(false);
  });

  it("adds input and output, or gives null", () => {
    expect(blendedPrice({ input1kTokens: 0.001, output1kTokens: 0.002 })).toBeCloseTo(0.003);
    expect(blendedPrice(router)).toBeNull();
    expect(blendedPrice(undefined)).toBeNull();
  });
});

describe("sumCosts", () => {
  it("is unknown when any cost is, including a negative one stored by an old run", () => {
    expect(sumCosts([0.1, 0.2])).toBeCloseTo(0.3);
    expect(sumCosts([])).toBe(0);
    expect(sumCosts([0.1, null])).toBeNull();
    expect(sumCosts([0.1, -36])).toBeNull();
  });
});

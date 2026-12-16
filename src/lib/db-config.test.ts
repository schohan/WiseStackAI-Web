import { describe, expect, it } from "vitest";
import { helloSupportsTransactions } from "./db-config";

describe("helloSupportsTransactions", () => {
  it("is on for a replica set member (Atlas, a single-node replica set)", () => {
    expect(helloSupportsTransactions({ setName: "atlas-abc-shard-0", isWritablePrimary: true } as never)).toBe(true);
  });

  it("is on for a mongos router", () => {
    expect(helloSupportsTransactions({ msg: "isdbgrid" })).toBe(true);
  });

  it("is off for a standalone mongod, whatever NODE_ENV says", () => {
    expect(helloSupportsTransactions({ isWritablePrimary: true } as never)).toBe(false);
  });
});

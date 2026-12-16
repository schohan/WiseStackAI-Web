import { describe, expect, it } from "vitest";
import { requireReplicaSet, StandaloneMongoError } from "./db-config";

describe("requireReplicaSet", () => {
  it("accepts a replica set member (Atlas, a one-node replica set)", () => {
    expect(() => requireReplicaSet({ setName: "rs0" })).not.toThrow();
  });

  it("accepts a mongos router", () => {
    expect(() => requireReplicaSet({ msg: "isdbgrid" })).not.toThrow();
  });

  it("refuses a standalone mongod and names the runbook", () => {
    expect(() => requireReplicaSet({})).toThrow(StandaloneMongoError);
    expect(() => requireReplicaSet({})).toThrow(/docs\/runbooks\/00-new-database\.md/);
  });
});

import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { QuickCompareService } from "./quick-compare.service";
import { quickCompareOpenForViewer } from "./quick-compare-access";

describe("quickCompareOpenForViewer", () => {
  it("keeps Quick Compare closed when the org flag is off", () => {
    expect(quickCompareOpenForViewer(false)).toBe(false);
  });

  it("stays open when the org flag is on", () => {
    expect(quickCompareOpenForViewer(true)).toBe(true);
  });
});

describe("QuickCompareService.assertEnabled", () => {
  const orgId = new ObjectId();

  it("does not consult the org flag for an internal platform job", async () => {
    const service = new QuickCompareService({} as Db, orgId, {
      viewerIsSuperadmin: true,
    });
    await expect(service.assertEnabled()).resolves.toBeUndefined();
  });
});

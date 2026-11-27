import { describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { ModelMatcherService } from "./model-matcher.service";
import { modelMatcherOpenForViewer } from "./model-matcher-access";

describe("modelMatcherOpenForViewer", () => {
  it("keeps Model Matcher closed when the org flag is off", () => {
    expect(modelMatcherOpenForViewer(false)).toBe(false);
  });

  it("stays open when the org flag is on", () => {
    expect(modelMatcherOpenForViewer(true)).toBe(true);
  });
});

describe("ModelMatcherService.assertEnabled", () => {
  const orgId = new ObjectId();

  it("does not consult the org flag for an internal platform job", async () => {
    const service = new ModelMatcherService({} as Db, orgId, {
      viewerIsSuperadmin: true,
    });
    await expect(service.assertEnabled()).resolves.toBeUndefined();
  });
});

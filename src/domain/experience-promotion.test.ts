import { describe, expect, it } from "vitest";
import { evaluateExperiencePromotion } from "./experience-promotion";

describe("experience promotion", () => {
  it("forbids mutating executable params", () => {
    const r = evaluateExperiencePromotion({
      experienceId: "e1",
      status: "archived",
      reviewerId: "u1",
      wouldMutateExecutableParams: true,
      hasMultiBatchEvidence: true,
      hasCounterExampleCheck: true,
      humanApproved: true,
    });
    expect(r.ok).toBe(false);
  });

  it("requires human review and keeps params untouched on approve", () => {
    const denied = evaluateExperiencePromotion({
      experienceId: "e1",
      status: "archived",
      reviewerId: null,
      wouldMutateExecutableParams: false,
      hasMultiBatchEvidence: true,
      hasCounterExampleCheck: true,
      humanApproved: false,
    });
    expect(denied.ok).toBe(true);
    if (denied.ok) {
      expect(denied.value.allowed).toBe(false);
      expect(denied.value.executableParamsUntouched).toBe(true);
    }

    const okRes = evaluateExperiencePromotion({
      experienceId: "e1",
      status: "pending_review",
      reviewerId: "u1",
      wouldMutateExecutableParams: false,
      hasMultiBatchEvidence: true,
      hasCounterExampleCheck: true,
      humanApproved: true,
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.value.allowed).toBe(true);
      expect(okRes.value.resultingStatus).toBe("approved_knowledge");
      expect(okRes.value.executableParamsUntouched).toBe(true);
    }
  });
});

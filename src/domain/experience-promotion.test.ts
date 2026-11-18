import { describe, expect, it } from "vitest";
import {
  EXPERIENCE_PROMOTION_RULE_VERSION,
  evaluateExperiencePromotion,
} from "./experience-promotion";

const baseOk = {
  experienceId: "e1",
  status: "pending_review" as const,
  reviewerId: "u1",
  reviewerRole: "owner" as const,
  wouldMutateExecutableParams: false,
  hasMultiBatchEvidence: true,
  hasCounterExampleCheck: true,
  hasValidLinkedCuppingEvidence: true,
  hasValidCurveEvidence: true,
  humanApproved: true,
};

describe("experience promotion", () => {
  it("forbids mutating executable params", () => {
    const r = evaluateExperiencePromotion({
      ...baseOk,
      status: "archived",
      wouldMutateExecutableParams: true,
    });
    expect(r.ok).toBe(false);
  });

  it("rejects approved_knowledge without valid cupping/curve evidence (stays pending)", () => {
    const denied = evaluateExperiencePromotion({
      ...baseOk,
      hasValidLinkedCuppingEvidence: false,
      hasValidCurveEvidence: false,
    });
    expect(denied.ok).toBe(true);
    if (denied.ok) {
      expect(denied.value.allowed).toBe(false);
      expect(denied.value.resultingStatus).toBe("pending_review");
      expect(denied.value.knowledgeKind).toBe("observational_archive");
      expect(denied.value.reasons.some((r) => r.includes("杯测"))).toBe(true);
      expect(denied.value.reasons.some((r) => r.includes("曲线"))).toBe(true);
      expect(denied.value.executableParamsUntouched).toBe(true);
    }
  });

  it("rejects when reviewer role is insufficient", () => {
    const denied = evaluateExperiencePromotion({
      ...baseOk,
      reviewerRole: "roaster",
    });
    expect(denied.ok).toBe(true);
    if (denied.ok) {
      expect(denied.value.allowed).toBe(false);
      expect(denied.value.reasons.some((r) => r.includes("角色"))).toBe(true);
    }
  });

  it("approves verified knowledge when evidence + owner/manager review present", () => {
    const deniedHuman = evaluateExperiencePromotion({
      ...baseOk,
      reviewerId: null,
      humanApproved: false,
    });
    expect(deniedHuman.ok).toBe(true);
    if (deniedHuman.ok) {
      expect(deniedHuman.value.allowed).toBe(false);
    }

    const okRes = evaluateExperiencePromotion(baseOk);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.value.allowed).toBe(true);
      expect(okRes.value.resultingStatus).toBe("approved_knowledge");
      expect(okRes.value.knowledgeKind).toBe("verified_knowledge");
      expect(okRes.value.ruleVersion).toBe(EXPERIENCE_PROMOTION_RULE_VERSION);
      expect(okRes.value.executableParamsUntouched).toBe(true);
    }
  });
});

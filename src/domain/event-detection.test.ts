import { describe, expect, it } from "vitest";
import { detectCandidateEvents } from "./event-detection";
import type { RoastSample } from "./types";

describe("detectCandidateEvents", () => {
  it("suggests TP near local BT minimum after charge", () => {
    const samples: RoastSample[] = Array.from({ length: 120 }, (_, t) => {
      const bt = t < 40 ? 180 - t : 140 + (t - 40) * 0.5;
      return {
        tSeconds: t,
        btC: bt,
        etC: bt + 10,
        sourceRow: t + 1,
        qualityFlags: [],
      };
    });
    const result = detectCandidateEvents(samples, { chargeTSeconds: 0 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value[0]?.type).toBe("tp");
    expect(result.value[0]?.tSeconds).toBe(40);
    expect(result.value[0]?.source).toBe("algorithm_suggested");
    expect(result.value[0]?.candidateStrength).toBe("medium");
    expect(result.value.every((e) => e.type !== "yellow")).toBe(true);
    expect(result.value[0]).not.toHaveProperty("confidence");
  });
});


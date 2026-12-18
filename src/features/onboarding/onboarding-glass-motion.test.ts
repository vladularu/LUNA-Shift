import { describe, expect, it } from "vitest";
import {
  edge,
  pullProgress,
  radius,
  releaseCurve,
  shouldOpen,
  smooth,
} from "./onboarding-glass-motion";

describe("LUNA Mondglas", () => {
  it("tracks the pull continuously and clamps overscroll", () => {
    expect(pullProgress(-1)).toBe(0);
    expect(pullProgress(800)).toBe(1);
    for (let d = 0; d < 680; d += 4) {
      const t = pullProgress(d);
      expect(687 - edge(t) + 245 * smooth(0.42, 1, t)).toBeCloseTo(d, 1);
    }
  });
  it("keeps the approved dome, lens and landing geometry", () => {
    expect([edge(0), radius(0), edge(0.5), edge(1), radius(1)]).toEqual([687, 235, 309, 256, 35]);
  });
  it("requires a deliberate swipe or a short quick flick", () => {
    expect(shouldOpen(74, 0)).toBe(false);
    expect(shouldOpen(75, 0)).toBe(true);
    expect(shouldOpen(27, 520)).toBe(false);
    expect(shouldOpen(28, 371)).toBe(true);
    expect(shouldOpen(-100, 0)).toBe(false);
  });
  it("keeps the tap duration and bounds the release tangent", () => {
    expect(releaseCurve(0, true, 0)).toEqual({ duration: 1820, slope: 0 });
    expect(releaseCurve(0.1, true, 1).slope).toBe(2.4);
    expect(releaseCurve(0.1, false, 0).duration).toBe(251);
  });
});

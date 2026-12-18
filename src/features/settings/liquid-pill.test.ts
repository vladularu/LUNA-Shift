import { describe, expect, it } from "vitest";
import { liquidPillFrame } from "@/ui/liquid-pill";

describe("appearance pill movement", () => {
  it.each([0, 1, 2])("fills exactly one segment at rest at %i", (index) => {
    expect(liquidPillFrame(index, index, 2)).toEqual({ left: index, width: 1, inset: 0 });
  });

  it("pulls the leading edge ahead and thins the middle symmetrically in both directions", () => {
    const right = liquidPillFrame(0.7, 0.3, 2);
    const left = liquidPillFrame(1.3, 1.7, 2);
    expect(right.left).toBeCloseTo(0.3);
    expect(right.left + right.width).toBeCloseTo(1.7);
    expect(right.width).toBeCloseTo(1.4);
    expect(right.inset).toBeCloseTo(2);
    expect(left.width).toBeCloseTo(right.width);
    expect(left.inset).toBeCloseTo(right.inset);
    expect(left.left + left.width).toBeCloseTo(3 - right.left);
  });

  it("compresses softly at either stop without pushing the pill out of the track", () => {
    const right = liquidPillFrame(2, 2.15, 2);
    const left = liquidPillFrame(0, -0.15, 2);
    expect(right.width).toBeCloseTo(0.94);
    expect(right.left + right.width).toBeCloseTo(3);
    expect(left.left).toBe(0);
    expect(left.width).toBeCloseTo(right.width);
    expect(left.inset).toBeLessThan(0);
  });

  it("bounds the stretch even during a two-segment jump or a fast reversal", () => {
    for (let i = -4; i <= 24; i++) {
      for (let j = -4; j <= 24; j++) {
        const { left, width, inset } = liquidPillFrame(i / 10, j / 10, 2);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(width).toBeGreaterThanOrEqual(0.939);
        expect(width).toBeLessThanOrEqual(1.521);
        expect(left + width).toBeLessThanOrEqual(3.001);
        expect(inset).toBeGreaterThan(-1);
        expect(inset).toBeLessThan(3);
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import { findSpot } from "../../src/lib/place.js";

describe("findSpot", () => {
  it("puts the first box in the top-left corner", () => {
    expect(findSpot([], 3, 3)).toEqual({ x: 0, y: 0, w: 3, h: 3 });
  });
  it("fills the row before going down, never overlapping", () => {
    const boxes = [{ x: 0, y: 0, w: 3, h: 3 }];
    expect(findSpot(boxes, 4, 2)).toEqual({ x: 3, y: 0, w: 4, h: 2 });
  });
  it("goes below when the row is full", () => {
    const boxes = [{ x: 0, y: 0, w: 12, h: 2 }];
    expect(findSpot(boxes, 3, 3)).toEqual({ x: 0, y: 2, w: 3, h: 3 });
  });
  it("clamps width to the 12-column canvas", () => {
    expect(findSpot([], 40, 2).w).toBe(12);
  });
});

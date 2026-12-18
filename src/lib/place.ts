export type Box = { x: number; y: number; w: number; h: number };

export const COLS = 12;

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** First free cell scanning rows top-down, left to right. Deterministic for a given canvas. */
export function findSpot(boxes: Box[], w: number, h: number): Box {
  const width = Math.min(Math.max(w, 2), COLS);
  for (let y = 0; ; y++) {
    for (let x = 0; x + width <= COLS; x++) {
      const cand = { x, y, w: width, h };
      if (!boxes.some((b) => overlaps(cand, b))) return cand;
    }
  }
}

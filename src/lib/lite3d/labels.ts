/** Label placement: keeps labels inside the canvas and drops the ones that would overlap a better-ranked label. */

export type LabelBox = { x: number; y: number; w: number; h: number };
export type PlacedLabel = LabelBox & { shown: boolean };

const overlaps = (a: LabelBox, b: LabelBox) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Greedy placement in priority order (first candidate wins): each box (x, y = top-left) is first clamped inside
 * `bounds`, then hidden if it overlaps an already shown label. Output keeps the input order.
 */
export function placeLabels(candidates: readonly LabelBox[], bounds: { w: number; h: number }, pad = 0): PlacedLabel[] {
  const shown: LabelBox[] = [];
  return candidates.map((c) => {
    const box = {
      x: Math.min(Math.max(pad, c.x), Math.max(pad, bounds.w - c.w - pad)),
      y: Math.min(Math.max(pad, c.y), Math.max(pad, bounds.h - c.h - pad)),
      w: c.w,
      h: c.h,
    };
    const fits = box.w <= bounds.w && box.h <= bounds.h && !shown.some((s) => overlaps(s, box));
    if (fits) shown.push(box);
    return { ...box, shown: fits };
  });
}

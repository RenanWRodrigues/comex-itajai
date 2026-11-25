/**
 * Splits a headline around the single word/number shown with the title gradient (skill ylumora-design, item 5).
 * Returns null when there is nothing to highlight, so the title renders as plain text.
 */
export function splitHighlight(
  text: string,
  highlight?: string,
): [before: string, match: string, after: string] | null {
  if (!highlight) return null;
  const i = text.indexOf(highlight);
  if (i < 0) return null;
  return [text.slice(0, i), highlight, text.slice(i + highlight.length)];
}

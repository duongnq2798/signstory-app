/** The provisional text as sentences, for the screen. A browser without Intl.Segmenter shows it as one line. */
export function draftLines(text: string): string[] {
  const parts = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text), (s) => s.segment)
    : [text];
  return parts.map((s) => s.trim()).filter(Boolean);
}

export const DISCLAIMER_TEXT = 'Draft English by AI, not an interpreter. It makes mistakes. ASL only.';

export function Disclaimer() {
  return <p role="note" className="text-sm/snug text-soft">{DISCLAIMER_TEXT}</p>;
}

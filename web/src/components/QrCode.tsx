import { qrMatrix } from '@/lib/share/qr';

/** A QR code as one drawing, black on white in every look, with the empty edge that a camera needs. Nothing when the text is too long. */
export function QrCode({ value, label, className = '' }: { value: string; label: string; className?: string }) {
  const m = qrMatrix(value);
  if (!m) return null;
  const size = m.length + 8;
  const d = m.map((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('');
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className={className}>
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

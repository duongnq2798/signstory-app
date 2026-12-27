/** A story is one strip of paper: the signing in cloth, the English on paper. The same shapes as in `app/icon.svg`. */
const CLOTH = ['M0 1l7.5 3v14L0 21z', 'M15 1l7.5 3v14L15 21z'];
const PAPER = ['M7.5 4L15 1v20l-7.5-3z', 'M22.5 4L30 1v20l-7.5-3z'];

export function Mark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="-1 0 32 22" strokeLinejoin="round" className={`h-[22px] w-8 shrink-0 stroke-cloth ${className}`.trim()}>
      {CLOTH.map((d) => <path key={d} d={d} className="fill-cloth" />)}
      {PAPER.map((d) => <path key={d} d={d} className="fill-surface" />)}
    </svg>
  );
}

import type { SessionCue } from '@/lib/session/describeSession';
import { Icon } from './ui/Icon';

/** Read from two metres away, so a short word is large. A sentence is smaller and stands over its hint. */
const isShort = (label: string) => label.length <= 12;

/**
 * The strip above the picture. It says what to do, and it is the one live region for the session. Its height does not change, so that
 * the picture never moves. Only where a small window or large text leaves no room does it grow, because no word may be cut off. `live`: the person is in the recording now, and the strip is cloth with a white light.
 */
export function StateLamp({ icon, label, hint, live }: SessionCue & { live: boolean }) {
  const short = isShort(label);
  return (
    <p role="status" aria-live="polite"
      className={`flex min-h-19 items-center gap-x-4 px-4 py-0.5 sm:min-h-18 ${live ? 'text-white' : 'text-ink'}`}>
      {live && <span aria-hidden className="size-5 shrink-0 rounded-full bg-surface forced-colors:bg-[CanvasText]" />}
      {!live && icon === '!' && <Icon name="warn" className="size-7" />}
      <span className={short ? 'flex items-center gap-x-4' : 'block'}>
        <strong className={short ? 'shrink-0 text-[2rem]/none font-semibold tracking-[-0.018em] sm:text-[2.5rem]/none' : 'block text-lg/tight font-semibold sm:text-xl/tight'}>{label}</strong>
        {hint && <span className={`block text-[0.9375rem]/[1.25] ${short ? 'sm:text-[1.0625rem]/[1.25]' : ''}`}>{hint}</span>}
      </span>
    </p>
  );
}

'use client';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { BATCH_ERROR_COPY, BatchError, translateFile } from '@/lib/batch/batchClient';
import { dropSecondReading, type SecondPhase } from '@/lib/batch/secondReading';
import { UPLOAD_PHASE_COPY } from '@/lib/batch/useUploadBook';
import { useUploadProgress } from '@/lib/batch/useUploadProgress';
import { assemble } from '@/lib/book/assembler';
import { CHANGE_ERROR_COPY, type BookChange, type ChangeError } from '@/lib/book/editor';
import { canRetranslate } from '@/lib/book/retranslate';
import { hasWork, hasWriting } from '@/lib/book/review';
import type { Book, Page, Segment } from '@/lib/book/types';
import { signedFrom } from '@/lib/capture/recordedMp4';
import { hasConsent } from '@/lib/consent';
import { ConsentGate } from './ConsentGate';
import { Button, buttonClass } from './ui/Button';
import { Icon } from './ui/Icon';
import { UploadProgress } from './UploadProgress';

const FAILED = 'We could not translate this video. Please try again.';
const OFF = 'Translation is off right now. Your story is saved.';
const KEPT = "We didn't catch any sentences in the whole video, so your sentences were kept.";
const OFFER = {
  needed: 'Live translation did not finish. IRIS 5 can read the whole video instead. This can take a few minutes.',
  optional: 'IRIS 5 can read the whole video again. This can take a few minutes.',
  alone: 'IRIS 5 can read the whole video instead. This can take a few minutes.',
} as const;
/** The second reading is on this device already, so taking it costs nothing and sends nothing. */
const STORED = 'IRIS 5 has read the whole video again. You can take that reading for every page.';
const TAKEN = 'Every page has the new reading now. Please check the pages again.';
const STAY = 'Stay on this page until the English is here.';
/** The second press of a double click must not answer a warning that has just appeared under the pointer. */
const DOUBLE_CLICK_GUARD_MS = 1_000;
/** The share panel on the same page has a Cancel too. */
const CANCEL = 'Cancel, translate the whole video';

type Props = {
  book: Book; pages: Page[]; videoUrl: string | null;
  change: (c: BookChange) => ChangeError | null;
  second: SecondPhase;
  /** The book has no page yet, and the screen has said why. So this is the way on, and does not say it again. */
  alone?: boolean;
  /** True while a translation runs or is about to. */
  onBusy: (busy: boolean) => void;
};

/** Goes on as soon as the gate around it opens. */
function GoOn({ to }: { to: () => void }) {
  const next = useEffectEvent(to);
  useEffect(() => next(), []);
  return null;
}

/** Another reading for the whole book: a batch translation, by itself when the book asks for it, or the second reading once it is there. */
export function RetranslatePanel({ book, pages, videoUrl, change, second, alone = false, onBusy }: Props) {
  const kind = canRetranslate(book, !!videoUrl);
  const who = book.sample ? 'sample' : 'self';
  const stored = kind === 'optional' ? book.secondReading : undefined;
  const discards = pages.some(hasWork);
  // By itself only once the person has agreed that the video leaves the device, and never over what somebody has done.
  const wanted = kind !== null && !!book.wantsBatch && !discards && !pages.some(hasWriting);
  const [auto, setAuto] = useState(() => wanted && hasConsent(who)); // it runs by itself, so there is nothing to offer
  const [phase, setPhase] = useState<'idle' | 'asking' | 'confirm' | 'uploading' | 'translating'>(wanted && !auto ? 'asking' : 'idle');
  const { progress, onProgress } = useUploadProgress(phase === 'uploading');
  const [error, setError] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  const [taken, setTaken] = useState(false); // the sentences were replaced here, so the focus and the reader need a line that says so
  const disposed = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const running = useRef(false);
  const warnedAt = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  const busy = auto || phase === 'uploading' || phase === 'translating';

  useEffect(() => {
    disposed.current = false;
    return () => { disposed.current = true; controller.current?.abort(); };
  }, []);
  useLayoutEffect(() => { onBusy(busy); }, [busy, onBusy]);
  // A press can take away the button that had the focus. Then the button that stands there now gets it.
  useLayoutEffect(() => {
    if (hadFocus.current && !box.current?.contains(document.activeElement)) box.current?.querySelector<HTMLElement>('[data-next]')?.focus();
  }, [phase, auto, taken]);

  async function run() {
    if (running.current || !videoUrl) return;
    running.current = true;
    if (book.wantsBatch) change({ type: 'batchStarted' }); // first, so a reload does not pay twice
    if (book.wantsSecond) change({ type: 'secondStarted' }); // this reading is the second one now
    dropSecondReading(book.id);
    const ac = new AbortController();
    controller.current = ac;
    const set = (fn: () => void) => { if (!disposed.current) fn(); };
    set(() => { setError(null); setKept(false); setPhase('uploading'); });
    let after: 'idle' | 'asking' = 'idle';
    try {
      const blob = await (await fetch(videoUrl, { signal: ac.signal })).blob();
      if (ac.signal.aborted) throw new BatchError('aborted');
      const segments = await translateFile(new Blob([blob], { type: book.recordingMime }), {
        signal: ac.signal,
        fromMs: signedFrom(book),
        onPhase: (p) => set(() => setPhase(p === 'translating' ? 'translating' : 'uploading')),
        onProgress,
      });
      if (ac.signal.aborted || disposed.current) return;
      const drafts = assemble(segments, { offsetMs: 0, durationMs: book.durationMs });
      const refused = change({ type: 'retranslate', drafts });
      if (refused) set(() => setError(CHANGE_ERROR_COPY[refused]));
      // The book kept its sentences if it had any. If it had none, it took the empty result and this panel is gone.
      else if (drafts.length === 0) set(() => setKept(true));
      else if (kind === 'optional') set(() => setTaken(true));
    } catch (e) {
      const off = e instanceof BatchError && (e.code === 'translation_off' || e.code === 'credits_exhausted');
      const message = off ? OFF : e instanceof BatchError ? BATCH_ERROR_COPY[e.code] : ac.signal.aborted ? BATCH_ERROR_COPY.aborted : FAILED;
      if (e instanceof BatchError && e.code === 'consent_required') after = 'asking';
      set(() => setError(message));
    } finally {
      running.current = false;
      set(() => { setAuto(false); setPhase(after); });
    }
  }
  function take(reading: Segment[]) {
    const refused = change({ type: 'retranslate', drafts: assemble(reading, { offsetMs: 0, durationMs: book.durationMs }) });
    setError(refused && CHANGE_ERROR_COPY[refused]);
    setTaken(!refused);
    setPhase('idle');
  }
  const go = () => (stored ? take(stored) : void run());
  const begin = () => {
    if (!discards) return go();
    warnedAt.current = performance.now();
    setPhase('confirm');
  };

  const startByItself = useEffectEvent(() => void run());
  useEffect(() => {
    if (!auto) return;
    // Not at once: in development React mounts everything twice, and the first unmount would stop the run.
    const timer = setTimeout(() => startByItself(), 0);
    return () => clearTimeout(timer);
  }, [auto]);

  // While the second reading runs, the closed question only keeps its place: it has nothing to offer yet, and nothing around it may jump.
  const waits = second === 'reading' && phase === 'idle';
  const [waited, setWaited] = useState(waits);
  if (waits && !waited) setWaited(true);
  const offers = taken || (kind !== null && stored?.length !== 0);
  if (!offers && !waited) return null;

  const panel = (
    <div ref={box} className="space-y-3" onFocus={() => { hadFocus.current = true; }}
      onBlur={(e) => { hadFocus.current = e.currentTarget.contains(e.relatedTarget); }}>
      {taken && <p role="status" tabIndex={-1} data-next="">{TAKEN}</p>}
      {kind && !auto && <p>{stored ? STORED : OFFER[alone && kind === 'needed' ? 'alone' : kind]}</p>}
      {kind && !auto && (phase === 'asking' ? (
        <ConsentGate who={who} recorded onCancel={() => setPhase('idle')}><GoOn to={begin} /></ConsentGate>
      ) : phase === 'confirm' ? (
        <div className="space-y-3">
          <p role="alert">This replaces the current sentences, the student&apos;s answers and any teacher edits.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => { if (performance.now() - warnedAt.current >= DOUBLE_CLICK_GUARD_MS) go(); }}>
              {stored ? 'Yes, take it' : 'Yes, translate'}
            </Button>
            <Button data-next aria-label={stored ? 'Cancel, keep the pages as they are' : CANCEL} onClick={() => setPhase('idle')}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button kind={alone && kind === 'needed' ? 'main' : undefined} aria-disabled={busy} data-next={busy ? undefined : ''} className="aria-disabled:opacity-50"
          onClick={() => {
            if (busy) return;
            if (pages.some(hasWriting)) setError(CHANGE_ERROR_COPY.has_writing); // before anything is asked, uploaded or paid for
            else if (stored || hasConsent(who)) begin();
            else setPhase('asking');
          }}>
          {stored ? 'Take it for every page' : 'Translate the whole video'}
        </Button>
      ))}
      {busy && phase !== 'translating' && <UploadProgress what="video" {...progress} />}
      {busy && <p role="status" className="empty:absolute">{phase === 'translating' && UPLOAD_PHASE_COPY.translating}</p>}
      {busy && <p>{STAY}</p>}
      {busy && <Button data-next aria-label={CANCEL} onClick={() => controller.current?.abort()}>Cancel</Button>}
      {kept && <p role="status">{KEPT}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );

  if (kind !== 'needed') {
    return (
      <details className={`group ${waits || !offers ? 'invisible' : ''}`}>
        <summary className={buttonClass('quiet', '-mx-2 cursor-pointer')}><Icon name="right" className="size-[18px] group-open:rotate-90" />Did the AI miss a lot?</summary>
        <div className="pt-1 pb-2">{panel}</div>
      </details>
    );
  }
  return (
    <section aria-labelledby="retranslate-h" >
      <h2 id="retranslate-h" className="sr-only">Translate the whole video</h2>
      {panel}
    </section>
  );
}

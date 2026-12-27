'use client';
import { useEffect, useRef } from 'react';
import { ClipStage, StageLayout, StageNotice } from '@/components/ClipStage';
import { Disclaimer } from '@/components/Disclaimer';
import { MakingBook } from '@/components/MakingBook';
import { Sheet } from '@/components/look/Sheet';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { UploadProgress } from '@/components/UploadProgress';
import { useClipPlayer } from '@/components/useClipPlayer';
import { troubleWith } from '@/lib/batch/checkFile';
import { UPLOAD_PHASE_COPY, type UploadPhase } from '@/lib/batch/useUploadBook';
import type { useUploadProgress } from '@/lib/batch/useUploadProgress';

const STEPS = ['checking', 'uploading', 'translating'] as const;
/** What a step is called when it is over. */
const DONE = { checking: 'Checking the video', uploading: 'Uploading your video', translating: '' };

type Props = {
  video: { file: File; url: string }; phase: UploadPhase; error: string | null;
  progress: ReturnType<typeof useUploadProgress>['progress'];
  /** As soon as the book is saved. */
  bookId: string | null;
  onStart: () => void; onStop: () => void; onChoose: () => void;
};

/** The chosen video in its cloth, and beside it what happens to it. Every video needs its own `key`, because the player remembers what went wrong. */
export function ChosenVideo({ video, phase, progress, error, bookId, onStart, onStop, onChoose }: Props) {
  const player = useClipPlayer();
  const at = STEPS.findIndex((s) => s === phase);
  const now = STEPS[at];
  const go = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  // Every step takes away the button that was pressed for it. The next one gets the focus, unless a person has moved it.
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) (now ? cancel : go).current?.focus({ preventScroll: true });
  }, [now]);
  const broken = player.trouble === 'browser';
  const start = () => { player.videoRef.current?.pause(); onStart(); };

  return (
    <StageLayout stage={broken ? <StageNotice problem>{troubleWith(video.file.type)}</StageNotice> : <ClipStage player={player} src={video.url} label="The video you chose" />}>
      <Sheet className="space-y-5">
        {phase === 'saving' ? <MakingBook bookId={bookId} /> : (
          <>
            <p className="text-lg font-semibold wrap-anywhere">{video.file.name}</p>
            {at >= 0 && (
              <ol className="space-y-2 text-lg">
                {STEPS.slice(0, at + 1).map((s, i) => (
                  <li key={s} className={`flex items-start gap-2 ${i === at ? 'font-semibold' : 'text-soft'}`}>
                    <Icon name={i === at ? 'right' : 'check'} className="mt-1 size-5" />
                    {i < at ? DONE[s] : s === 'uploading' ? <div className="min-w-0 grow"><UploadProgress what="video" {...progress} /></div> : UPLOAD_PHASE_COPY[s]}
                  </li>
                ))}
              </ol>
            )}
            <p role="status" className="sr-only">{now && now !== 'uploading' && UPLOAD_PHASE_COPY[now]}</p>
            {error && at < 0 && !broken && <p role="alert" className="font-semibold text-problem">{error}</p>}
            <div className="flex flex-wrap gap-2">
              {at < 0 && !broken && <Button ref={go} kind="main" onClick={start}>Translate this video</Button>}
              {at < 0 && <Button onClick={onChoose}>Choose another video</Button>}
              {at > 0 && <Button ref={cancel} onClick={onStop}>Cancel</Button>}
            </div>
            <Disclaimer />
          </>
        )}
      </Sheet>
    </StageLayout>
  );
}

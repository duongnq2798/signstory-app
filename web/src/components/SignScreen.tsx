'use client';
import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useConsent } from '@/lib/consent';
import { captionsComing, isAtRisk, SAMPLE_CONTROL_LABEL, storyControls } from '@/lib/session/controls';
import { describeSession } from '@/lib/session/describeSession';
import { SAMPLE_NOTE, SIGNER_NOTE } from '@/lib/sample';
import { draftLines } from '@/lib/session/draftLines';
import type { SignSession } from '@/lib/session/useSignSession';
import { CameraPreview } from '@/components/CameraPreview';
import { CameraHelp } from '@/components/CameraHelp';
import { StateLamp } from '@/components/StateLamp';
import { StoryClock } from '@/components/StoryClock';
import { StoryControls } from '@/components/StoryControls';
import { CaptionStrip, EnglishSwitch } from '@/components/CaptionStrip';
import { Disclaimer } from '@/components/Disclaimer';
import { LibraryLink } from '@/components/LibraryLink';
import { MakingBook } from '@/components/MakingBook';
import { Sheet } from '@/components/look/Sheet';
import { TopBar } from '@/components/look/TopBar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useLeaveGuard } from '@/components/useLeaveGuard';

/**
 * The picture takes the height that the window leaves: the bar, the strip and the edges need 183 px. Its mount is as wide as the
 * picture and 10 px of cloth at each side, and never too narrow for the words over it. On a narrow window the sheet hangs under it.
 */
const DESK = 'mt-2 w-[min(100%+2*var(--pad)-16px,max(69svh+20px,20rem))] justify-self-center beside:grid beside:w-full beside:grid-cols-[clamp(min(24rem,50%),calc((100svh-183px)*4/3+20px),58%)_minmax(0,1fr)]';
/** The edge grows from 10 to 18 px without moving anything: the 8 px more lie outside, over the desk and the edge of the sheet. */
const LIVE_EDGE = 'bg-cloth outline-8 outline-cloth outline-solid';

type Props = {
  session: SignSession; heading: string;
  /** What to know before Start. */
  children?: ReactNode;
};

/** The one screen for /sign, /sample and /record. With a clip in place of the camera, the reader watches and does not sign. */
export function SignScreen({ session: s, heading, children }: Props) {
  const router = useRouter();
  const { session: state, saving, recordingFailed, sample, noAi } = s;
  const atRisk = isAtRisk({ state, saving, recordingFailed, pendingSave: s.canRetrySave, saved: s.savedBookId !== null });
  useLeaveGuard(atRisk);

  // The server asked for the consent again after Start. Whoever gives it has pressed Start already.
  const agreed = useConsent(sample ? 'sample' : 'self');
  const asked = state.kind === 'failed' && !state.storyStarted && state.code === 'consent_required';
  const startAgain = useEffectEvent(() => s.startAgain());
  useEffect(() => { if (asked && agreed) startAgain(); }, [asked, agreed]);

  const cue = describeSession(state, {
    saving: saving && s.savedBookId === null, recordingFailed, saveError: s.saveError !== null, waitedMs: s.waitedMs, camera: s.camera, sample,
    frozen: s.transcript.frozen, lost: s.lost,
  });
  const controls = storyControls({ state, saving, waitedMs: s.waitedMs, hasCamera: s.stream !== null && !s.cameraError });
  const live = !saving && (state.kind === 'ready' || state.kind === 'signing' || state.kind === 'recording');
  const making = saving || state.kind === 'finalizing';
  const startFailed = state.kind === 'failed' && !state.storyStarted;
  /** No translation at all, now or later. So nothing on the sheet may speak of one. */
  const off = controls.includes('recordForYourself');
  const untranslated = off || (state.kind === 'recording' && state.untranslated === true);
  // After Stop there is nothing left to advise, also when the story could not be saved.
  const advises = state.kind === 'idle' || (!sample && !live && state.kind !== 'done' && !(state.kind === 'failed' && state.storyStarted));
  // A story that waits to be saved comes before a camera that has stopped.
  const cameraTrouble = !s.canRetrySave && !recordingFailed ? s.cameraError : null;
  // The person who signs reads the advice until "Sign now". Who only watches sees from Start on where the English will be.
  const drafting = captionsComing(state) && !saving && (live || (sample && state.kind !== 'idle'));
  const clock = !sample && s.recordingStartAt !== null && !startFailed
    && <StoryClock storyStartAt={s.storyStartAt} recordingStartAt={s.recordingStartAt} large={live && !drafting} />;

  const buttons = s.canRetrySave ? <Button kind="main" onClick={s.retrySave} className="min-h-14! w-full text-lg">Try saving again</Button>
    : recordingFailed ? <ButtonLink kind="main" href="/" className="min-h-14! w-full text-lg">Back to your books</ButtonLink>
    : (
      <StoryControls controls={controls} leads={!(off && sample)} labels={sample ? SAMPLE_CONTROL_LABEL : undefined} press={{
        start: s.start, cancel: s.cancel, recordOnly: s.continueWithoutLive, recordForYourself: s.continueWithoutLive,
        retryLive: s.retryLive, stop: s.stop, saveSoFar: s.stop,
      }} />
    );

  return (
    <Screen width="stage" desk="student">
      <TopBar home={<LibraryLink atRisk={atRisk} onLeave={() => router.push('/')} />} />
      <div className={DESK}>
        <div className={`relative z-1 self-start forced-colors:border ${live ? LIVE_EDGE : 'bg-stone'}`}>
          <StateLamp {...cue} live={live} />
          <div className="px-2.5 pb-2.5">
            <CameraPreview stream={s.cameraError && !making ? null : s.stream} still={making} sample={sample} />
          </div>
        </div>
        <Sheet className="flex flex-col gap-4 -mx-2 beside:mx-0">
          <h1 className={state.kind === 'idle' ? '' : 'sr-only'}>{heading}</h1>
          {making ? <div className="grid grow place-items-center sm:py-4"><MakingBook bookId={s.savedBookId} /></div>
            : cameraTrouble ? <CameraHelp error={cameraTrouble} onRetry={s.retryCamera} />
            : (
              <>
                {drafting ? (
                  <CaptionStrip lines={draftLines(s.transcript.segments.map((x) => x.text).join(' '))} frozen={s.transcript.frozen} sample={sample} clock={clock} />
                ) : (
                  <>
                    {clock}
                    <div className="grow space-y-3 text-xl/snug sm:text-2xl/snug">
                      {advises && (off ? <p>You write the English yourself, or keep a page in ASL only.</p> : children)}
                      {state.kind === 'idle' && !sample && <p className="text-base text-soft">Up to 3 minutes per story.</p>}
                    </div>
                    {s.saveError && <p role="alert" className="font-semibold text-problem">{s.saveError}</p>}
                  </>
                )}
                {off && sample && <ButtonLink kind="main" href="/s/sample" className="min-h-14! text-lg/tight">Open the sample book</ButtonLink>}
                {/* One place for all states: a button that is mounted again would lose the keyboard focus. */}
                {buttons}
                {sample && !off && (startFailed || controls.includes('recordOnly')) && <ButtonLink kind="quiet" href="/s/sample" className="-mx-2 self-start">Open the sample book</ButtonLink>}
                {drafting && !sample && <EnglishSwitch />}
                {off && !sample && <ButtonLink kind="quiet" href="/s/sample" className="-mx-2 self-start">Open the sample book</ButtonLink>}
                {sample && <p className="font-semibold">{untranslated ? SIGNER_NOTE : SAMPLE_NOTE}</p>}
                {!noAi && !untranslated && <Disclaimer />}
              </>
            )}
        </Sheet>
      </div>
    </Screen>
  );
}

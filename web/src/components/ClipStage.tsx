'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { WHOLE_STORY, clipProgress, isWholeStory } from '@/lib/clip';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import type { ClipPlayer } from './useClipPlayer';

/** White on the cloth. `data-still`: they answer with their ground alone, because nothing moves beside a clip that plays. */
const CONTROL = 'min-h-11! min-w-0 border-transparent! px-0! py-0! text-[0.9375rem] leading-none gap-1.5! @max-[23rem]:gap-1! @max-[20rem]:flex-col focus-visible:z-10';
const ICON = 'size-[18px] @max-[23rem]:size-4';
const MOUNT = 'bg-cloth px-2.5 pt-2.5';

function Panel({ problem, children }: { problem: boolean; children: ReactNode }) {
  return (
    <div role={problem ? 'alert' : undefined} className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-[2px] bg-stone p-5 text-center font-semibold text-balance beside:aspect-4/3">
      {problem && <Icon name="warn" className="size-6" />}{children}
    </div>
  );
}

/** An empty mount, where the picture would be. It says why there is none. */
export function StageNotice({ problem = false, children }: { problem?: boolean; children: ReactNode }) {
  return <div className={`${MOUNT} pb-2.5`}><Panel problem={problem}>{children}</Panel></div>;
}

/** Only after a moment, because most clips are there at once and a flash says nothing. */
const WAITING = 'animate-pulse bg-surface/60 transition-colors delay-300 motion-reduce:animate-none';

/** A thin line in the cloth that shows how far the clip is. It moves on every frame, so it writes to the element and leaves React out. */
function ProgressLine({ player: { videoRef, clip, playing, waiting, currentMs } }: { player: ClipPlayer }) {
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const draw = () => {
      const piece = clip ?? WHOLE_STORY;
      const endMs = Math.min(piece.endMs, video.duration * 1000 || Infinity);
      if (line.current) line.current.style.scale = `${clipProgress(currentMs(), { ...piece, endMs })} 1`;
    };
    let frame = 0;
    const follow = () => { draw(); frame = requestAnimationFrame(follow); };
    if (playing) follow();
    else draw();
    video.addEventListener('timeupdate', draw); // the video can also move while it stands still
    return () => { cancelAnimationFrame(frame); video.removeEventListener('timeupdate', draw); };
  }, [videoRef, clip, playing, currentMs]);
  return (
    <div aria-hidden className={`mb-[3px] h-[3px] ${waiting ? WAITING : 'bg-cloth-deep'}`}>
      <div ref={line} className="h-full origin-left scale-x-0 bg-surface forced-colors:bg-[CanvasText]" />
    </div>
  );
}

/**
 * The one picture of a screen, in its mount of raspberry cloth. Its buttons stand under it, because nothing may cover the hands.
 * `still` is a picture that stands there until the first Play. Before that press the video is not loaded at all.
 */
export function ClipStage({ player, src, label, still, children }: { player: ClipPlayer; src: string | null; label: string; still?: string; children?: ReactNode }) {
  const [asked, setAsked] = useState(false);
  if (player.playing && !asked) setAsked(true);
  const { videoRef, videoProps, playing, waiting, slow, repeat, trouble, toggle, again, setSlow, setRepeat } = player;
  if (!src) return <StageNotice>The video for this story is not on this device.</StageNotice>;
  if (trouble === 'browser') return <StageNotice problem>This browser cannot play the video. Try Chrome or Edge.</StageNotice>;
  const lost = trouble === 'line';
  const clip = player.clip ?? WHOLE_STORY;
  // The sentence of page 3 has a button "Play page 3" too, and no two buttons of a screen may have the same name.
  const play = isWholeStory(clip) ? `Play ${clip.name}` : `Play ${clip.name} here`;
  return (
    <div>
      <div className={`${MOUNT} pb-1.5 [--picture:calc((50svh-68px-var(--note,0px))*4/3)]`}>
        {lost && <Panel problem>We could not load the video.</Panel>}
        <div hidden={lost} aria-busy={waiting || undefined} className="mx-auto pinned:max-w-(--picture)">
          <div className="aspect-4/3 overflow-hidden rounded-[2px]">
            <video ref={videoRef} src={src} {...videoProps} onClick={toggle}
              muted playsInline disablePictureInPicture poster={still} preload={still && !asked ? 'none' : 'metadata'} aria-label={label} className="size-full object-contain" />
          </div>
          <ProgressLine player={player} />
        </div>
        <div className="@container mx-auto pinned:max-w-[max(17rem,var(--picture))]">
          <div className="grid grid-cols-4 gap-1.5">
            {lost ? ( // the same button for React, so it keeps the focus
              <Button data-still onClick={again} className={`${CONTROL} col-span-full`}><Icon name="again" className={ICON} />Try again</Button>
            ) : (
              <Button data-still aria-label={playing ? `Pause ${clip.name}` : play} onClick={toggle} className={CONTROL}>
                <Icon name={playing ? 'pause' : 'play'} className={ICON} />{playing ? 'Pause' : 'Play'}
              </Button>
            )}
            {!lost && (
              <>
                <Button data-still aria-label={`Start ${clip.name} again`} onClick={again} className={CONTROL}><Icon name="again" className={ICON} />Again</Button>
                <Button data-still aria-pressed={slow} onClick={() => setSlow(!slow)} className={CONTROL}><Icon name={slow ? 'check' : 'slow'} className={ICON} />Slow</Button>
                <Button data-still aria-pressed={repeat} onClick={() => setRepeat(!repeat)} className={CONTROL}><Icon name={repeat ? 'check' : 'repeat'} className={ICON} />Loop</Button>
              </>
            )}
          </div>
        </div>
      </div>
      {trouble === 'jump' && (
        <p role="alert" data-note data-jump className="py-2 max-sm:px-(--pad)">This browser can only play the whole story. To play one page, use Chrome or Edge on a computer.</p>
      )}
      {children && <div data-note className="py-2 text-soft max-sm:px-(--pad) beside:absolute beside:inset-x-0 beside:top-full beside:pt-6">{children}</div>}
    </div>
  );
}

/**
 * The stage beside the words, or above them on a narrow screen, where it is pinned, so the clip that plays is always in view.
 * It takes the height that the window has left (the bar, the steps, the heading, the way on and the foot of the mount need
 * 301 px), and never more than half of the width. A note under the picture hangs down beside the way on, so it takes no height from the picture.
 * Pinned, it takes at most half of the height, with its note.
 * On a desk the two are leaves of one strip and touch: a Sheet that comes first is as high as the picture. On paper they keep a distance.
 * `globals.css` keeps what gets the focus out from behind a pinned stage.
 * A very low window, like a page at 400% zoom, has no room for both, so there it scrolls away with the words.
 */
export function StageLayout({ stage, children }: { stage: ReactNode; children: ReactNode }) {
  return (
    <div className="has-[[data-note]]:[--note:40px] has-[[data-jump]]:[--jump:56px] beside:grid beside:grid-cols-[clamp(min(26rem,50%),calc((100svh-301px-var(--jump,0px))*4/3+20px),50%)_minmax(0,1fr)]">
      <div data-stage className="z-10 bg-(--ground) max-sm:-mx-(--pad) pinned:has-[video]:sticky pinned:has-[video]:top-0 beside:sticky beside:top-0 beside:self-start [@media(height<18rem)]:static!">
        {stage}
      </div>
      <div className="leaf space-y-5">{children}</div>
    </div>
  );
}

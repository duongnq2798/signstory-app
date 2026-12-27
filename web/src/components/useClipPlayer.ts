'use client';
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type ComponentProps, type RefObject } from 'react';
import { clipIsGone, storyFrom, type Clip } from '@/lib/clip';
import { createClipPlayer, type ClipState } from '@/lib/clipPlayer';

export type ClipPlayer = ClipState & {
  videoRef: RefObject<HTMLVideoElement | null>;
  videoProps: Pick<ComponentProps<'video'>, 'onPlay' | 'onPause' | 'onEnded' | 'onTimeUpdate' | 'onProgress' | 'onLoadedMetadata' | 'onLoadedData' | 'onError'>;
  /** From its start. */
  play(clip: Clip): void;
  /** Its first frame, not playing. */
  show(clip: Clip): void;
  /** Pause, or go on from where it stopped. At the end, from the start. Without a clip, the whole story. */
  toggle(): void;
  again(): void;
  setSlow(on: boolean): void;
  setRepeat(on: boolean): void;
  currentMs(): number;
};

export function useClipPlayer(): ClipPlayer {
  const [player] = useState(createClipPlayer);
  const state = useSyncExternalStore(player.subscribe, player.state, player.state);

  // On a page that the server has rendered, the video can fail before React is there to hear it.
  useEffect(() => { player.checkVideo(); return player.dispose; }, [player]);

  // `timeupdate` comes about four times a second, which is too late to stop before the next sentence.
  useEffect(() => {
    if (!state.playing) return;
    let frame = requestAnimationFrame(function look() {
      player.onFrame();
      frame = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(frame);
  }, [player, state.playing]);

  const { videoRef, videoProps, play, show, toggle, again, setSlow, setRepeat, currentMs } = player;
  return { ...state, videoRef, videoProps, play, show, toggle, again, setSlow, setRepeat, currentMs };
}

/**
 * For a screen whose pages can all be replaced. When the page on the stage is not in the book any more, or the book has none,
 * the whole story takes its place. It begins at `fromMs`. A layout effect, so that a list which opens one of the new pages
 * in an effect of its own has the last word.
 */
export function useStageFollowsPages({ clip, show }: ClipPlayer, pages: { id: string }[] | null, fromMs?: number) {
  const gone = pages !== null && (clipIsGone(clip, pages) || (clip === null && pages.length === 0));
  useLayoutEffect(() => { if (gone) show(storyFrom(fromMs)); }, [gone, show, fromMs]);
}

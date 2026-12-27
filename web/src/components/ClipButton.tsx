'use client';
import { useRef, type MouseEvent, type ReactNode } from 'react';
import type { Clip } from '@/lib/clip';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import type { ClipPlayer } from './useClipPlayer';

/** When the video only did not come, the next try can work. */
const canPlay = ({ trouble }: ClipPlayer) => trouble === null || trouble === 'line';

/** Plays the clip of one sentence on the stage, from its start. */
export function ClipButton({ player, clip, className = '' }: { player: ClipPlayer; clip: Clip; className?: string }) {
  if (!canPlay(player)) return null;
  const onStage = player.clip?.id === clip.id;
  const word = onStage && player.playing && !player.waiting ? 'Playing' : 'Play';
  return (
    <Button aria-label={`${word} ${clip.name}`} aria-current={onStage ? 'true' : undefined} onClick={() => player.play(clip)}
      className={`w-28 shrink-0 px-2! ${className}`.trim()}>
      <Icon name="play" className="size-[18px]" />{word}
    </Button>
  );
}

/** On a phone the word stands under its icon, as on the stage, so that the sentence gets the width. */
const IN_ROW = 'self-start max-sm:w-20 max-sm:flex-col max-sm:gap-0.5! max-sm:px-1! max-sm:py-1! max-sm:leading-tight after:absolute after:inset-0';

/** As long as a second click can still make it a double click, which marks a word. */
const DOUBLE_MS = 250;

/**
 * One sentence in a list that people read. A tap anywhere on it plays its clip. Without a clip it is only words.
 * The sentence lies above the tap area of the button, so that a reader can mark a word and look it up. Playing brings the
 * picture into view, so a click of the mouse waits: the words must not move away between the two clicks.
 */
export function ClipRow({ player, clip, number, children }: { player: ClipPlayer; clip: Clip | null; number: number; children: ReactNode }) {
  const onStage = clip !== null && player.clip?.id === clip.id;
  const waits = useRef(0);
  const tap = (e: MouseEvent) => {
    clearTimeout(waits.current);
    if (e.detail > 1) return;
    const byFinger = (e.nativeEvent as PointerEvent).pointerType === 'touch';
    waits.current = window.setTimeout(() => { if (clip && canPlay(player) && !getSelection()?.toString()) player.play(clip); }, byFinger ? 0 : DOUBLE_MS);
  };
  return (
    <div className={`relative flex gap-3 border-[1.5px] bg-surface p-3 ${onStage ? 'border-ink' : 'border-line'}`}>
      <span aria-hidden className="py-3 leading-7 text-soft tabular-nums sm:py-2">{number}.</span>
      <div onClick={tap} className="relative z-1 min-w-0 flex-1 wrap-anywhere py-3 text-lg/7 sm:py-2">{children}</div>
      {clip && <ClipButton player={player} clip={clip} className={IN_ROW} />}
    </div>
  );
}

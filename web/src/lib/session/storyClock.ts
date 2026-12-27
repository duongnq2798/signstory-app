import { CLOCK_WARN_MS, MAX_LIVE_WAIT_MS, MAX_RECORDING_MS, MAX_STORY_MS } from '@/lib/config';

type Times = { now: number; storyStartAt: number | null; recordingStartAt: number };

/** Time left to sign. Waiting for a live slot does not use up the story, but it does use up the recording. */
export function remainingMs({ now, storyStartAt, recordingStartAt }: Times): number {
  if (storyStartAt === null) return MAX_STORY_MS;
  return Math.max(0, Math.min(storyStartAt + MAX_STORY_MS - now, recordingStartAt + MAX_RECORDING_MS - now));
}

export function clockText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const left = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`;
  return ms <= CLOCK_WARN_MS ? `Almost full: ${left}` : left;
}

/** What a screen reader hears once, near the end. The real number: who chose late to record has less than 15 seconds from the start. */
export function lastSeconds(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return ms > CLOCK_WARN_MS || s === 0 ? '' : `${s} ${s === 1 ? 'second' : 'seconds'} left.`;
}

/** 'wait': stop trying for a live slot. 'stop': the recording is full, so end it as if Stop had been pressed. */
export function limitReached(o: Times & { connecting: boolean }): 'wait' | 'stop' | null {
  const recorded = o.now - o.recordingStartAt;
  if (recorded >= MAX_RECORDING_MS || remainingMs(o) === 0) return 'stop';
  return o.storyStartAt === null && o.connecting && recorded >= MAX_LIVE_WAIT_MS ? 'wait' : null;
}

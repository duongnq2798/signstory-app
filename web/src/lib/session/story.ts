import { assemble } from '@/lib/book/assembler';
import { defaultTitle } from '@/lib/book/review';
import { getBookStore } from '@/lib/book/storeClient';
import type { Book, DraftPage, LiveOutcome } from '@/lib/book/types';
import type { Recording } from '@/lib/capture/recorder';
import { ensureSeekable } from '@/lib/capture/seekable';
import { MODELS, TIME_ANCHOR_CORRECTION_MS } from '@/lib/config';
import { SAMPLE } from '@/lib/sample';
import type { TranscriptState } from './transcript';

/** A finished recording and what the book will say about it. Kept until it is saved, so a failed save can be tried again. */
export type Story = {
  recording: Recording; drafts: DraftPage[]; live: LiveOutcome; wantsBatch?: true; wantsSecond?: true; sample?: true; noAi?: true;
  timing: { offsetMs: number; correctionMs: number };
};

/** Stopped so soon that the recorder has no picture yet. After a longer story, an empty file means that something is broken. */
export const tooShort = (recording: Recording, storyMs: number) => recording.blob.size === 0 && storyMs < 5_000;

/** `t0` is when the recorder started and `slrStartAt` when recognition did, or null if it never did. */
export function toStory(o: {
  recording: Recording; t0: number; slrStartAt: number | null; transcript: TranscriptState;
  /** Recorded without live translation, and wanted as a whole later. */
  recordOnly: boolean; sample: boolean; noAi?: boolean;
}): Story {
  const { recording, slrStartAt, transcript } = o;
  const offsetMs = slrStartAt === null ? 0 : slrStartAt - o.t0 + TIME_ANCHOR_CORRECTION_MS;
  const live: LiveOutcome = slrStartAt === null ? 'not_started' : transcript.done ? 'complete' : 'partial';
  return {
    recording,
    // Provisional text leaves sentences out and makes others up, so only the final text becomes pages.
    drafts: live === 'complete' ? assemble(transcript.segments, { offsetMs, durationMs: recording.durationMs }) : [],
    live,
    ...((o.recordOnly || live === 'partial') && { wantsBatch: true }),
    ...(live === 'complete' && { wantsSecond: true }),
    ...(o.sample && { sample: true }),
    ...(o.noAi && { noAi: true }),
    timing: { offsetMs, correctionMs: TIME_ANCHOR_CORRECTION_MS },
  };
}

export async function saveStory({ recording, drafts, ...about }: Story): Promise<Book> {
  const store = await getBookStore();
  const video = await ensureSeekable(recording.blob, recording.mime, recording.durationMs);
  return store.createBook(
    { title: about.sample ? SAMPLE.title : defaultTitle(new Date()), source: 'live', recordingMime: recording.mime, durationMs: recording.durationMs,
      models: { final: MODELS.final, interim: MODELS.interim }, ...about },
    drafts, video,
  );
}

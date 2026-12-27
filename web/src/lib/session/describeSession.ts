import type { CameraStatus } from '@/lib/capture/camera';
import { BUSY_TEXT_AFTER_MS } from '@/lib/config';
import type { SessionState } from './machine';

/** `untouched`: nobody chose a way on until the recording was full. */
export type LostRecording = 'untouched' | 'tooShort';
export type SessionCue = { icon: string; label: string; hint: string };
type DescribeOpts = {
  saving?: boolean; saveError?: boolean; recordingFailed?: boolean; waitedMs?: number; camera?: CameraStatus;
  /** A clip stands in for the camera, so the reader is not the one who signs. */
  sample?: boolean;
  /** The live English stands still until the final text comes. */
  frozen?: boolean;
  /** Why the last recording was thrown away. */
  lost?: LostRecording | null;
};

const cue = (icon: string, label: string, hint = ''): SessionCue => ({ icon, label, hint });
const GETTING_READY = cue('◌', 'Wait', 'Getting live translation ready.');

/** What is said about the signer and the picture. */
const CAMERA_WORDS = {
  now: 'Sign now',
  opening: 'Opening your camera…',
  missing: 'Camera needed',
  start: 'Press Start. Then wait until you see "Sign now".',
  ready: 'Live English is on. Take your time.',
  signing: 'We see you signing.',
  recording: 'Your video is recording. We translate it after you stop.',
  goesOn: 'Your video is still recording.',
};
const NO_TRANSLATION = 'Your video is recording.';
const CAMERA_QUESTION = 'Your browser is asking to use the camera. Choose Allow.';
const LOST: Record<LostRecording, string> = {
  untouched: 'That took too long, so nothing was saved. Press Start when you are ready.',
  tooShort: 'That was too short to save. Press Start and sign your story.',
};
const SAMPLE_WORDS: typeof CAMERA_WORDS = {
  now: 'Watch now',
  opening: 'Loading the sample…',
  missing: 'Not ready',
  start: 'Press Start. Then the sample signer signs here.',
  ready: 'IRIS 5 is reading the signing live.',
  signing: 'We see the sample signer.',
  recording: 'The sample signer is signing. We translate the video after it ends.',
  goesOn: 'The sample is still being recorded.',
};

/** Every normal start passes the waiting room, so a stay at the front of the line is not called busy at once. */
function describeWaiting(position: number | null, waitedMs: number): SessionCue {
  const ahead = (position ?? 1) > 1;
  if (!ahead && waitedMs < BUSY_TEXT_AFTER_MS) return GETTING_READY;
  const place = ahead ? ` You are number ${position} in line.` : position ? ' You are next.' : '';
  return cue('⧗', 'Wait', `Live translation is busy.${place}`);
}

export function describeSession(state: SessionState, opts: DescribeOpts = {}): SessionCue {
  if (state.kind === 'done' || state.kind === 'failed') {
    if (opts.saving) return cue('◌', 'Saving', 'Saving your book…');
    // Never contradict the failure alert that sits next to the lamp.
    if (opts.recordingFailed) return cue('!', 'Not saved', 'Stopped. This story could not be saved.');
    if (opts.saveError) return cue('!', 'Not saved yet', 'Stopped. Your story is not saved yet.');
  }
  const words = opts.sample ? SAMPLE_WORDS : CAMERA_WORDS;
  switch (state.kind) {
    case 'idle':
      if (opts.camera === 'opening') return cue('◌', words.opening);
      if (opts.camera === 'asking') return cue('◌', words.opening, CAMERA_QUESTION);
      if (opts.camera === 'error') return cue('!', words.missing);
      return cue('○', 'Ready', opts.lost ? LOST[opts.lost] : words.start);
    case 'requesting':
    case 'connecting': return GETTING_READY;
    case 'waiting': return describeWaiting(state.position, opts.waitedMs ?? 0);
    case 'ready': return cue('●', words.now, opts.frozen ? words.goesOn : words.ready);
    case 'signing': return cue('✋', 'Signing', words.signing);
    case 'recording': return cue('●', words.now, state.untranslated ? NO_TRANSLATION : words.recording);
    case 'finalizing': return cue('◌', 'Finishing', 'A long story can take 15 seconds.');
    case 'done': return cue('■', 'Finished', 'Recording finished.');
    case 'failed':
      return state.storyStarted
        ? cue('!', 'Live translation stopped', `${state.message} ${words.goesOn} Press "Save what I have".`)
        : cue('!', 'Live translation did not start', state.message);
  }
}

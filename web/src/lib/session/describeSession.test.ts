import { describe, expect, it } from 'vitest';
import { BUSY_AFTER_MS, BUSY_TEXT_AFTER_MS } from '@/lib/config';
import { describeSession } from './describeSession';
import type { SessionState } from './machine';

const failed = (storyStarted: boolean, message = 'The live connection was lost.'): SessionState =>
  ({ kind: 'failed', code: 'x', message, storyStarted });
const said = (...args: Parameters<typeof describeSession>) => {
  const { label, hint } = describeSession(...args);
  return [label, hint];
};

describe('describeSession', () => {
  it('idle: says what the camera is doing before it says how to start', () => {
    expect(said({ kind: 'idle' }, { camera: 'opening' })).toEqual(['Opening your camera…', '']);
    expect(said({ kind: 'idle' }, { camera: 'asking' })).toEqual(['Opening your camera…', 'Your browser is asking to use the camera. Choose Allow.']);
    expect(said({ kind: 'idle' }, { camera: 'error' })).toEqual(['Camera needed', '']);
    expect(said({ kind: 'idle' }, { camera: 'ready' })).toEqual(['Ready', 'Press Start. Then wait until you see "Sign now".']);
  });

  it('says why the last recording is gone, and that Start works again', () => {
    expect(said({ kind: 'idle' }, { camera: 'ready', lost: 'untouched' })).toEqual(['Ready', 'That took too long, so nothing was saved. Press Start when you are ready.']);
    expect(said({ kind: 'idle' }, { camera: 'ready', lost: 'tooShort' })).toEqual(['Ready', 'That was too short to save. Press Start and sign your story.']);
  });

  it('promises no translation when none will come, for the camera and for the sample signer', () => {
    for (const sample of [false, true]) {
      expect(said({ kind: 'recording', untranslated: true }, { sample })).toEqual([sample ? 'Watch now' : 'Sign now', 'Your video is recording.']);
    }
  });

  it('tells the person to wait, and why, until recognition has started', () => {
    const getting = ['Wait', 'Getting live translation ready.'];
    for (const waitedMs of [0, 60_000]) {
      expect(said({ kind: 'requesting' }, { waitedMs })).toEqual(getting);
      expect(said({ kind: 'connecting' }, { waitedMs })).toEqual(getting);
    }
    // Every normal start passes the waiting room, so a short stay at the front is not a queue.
    for (const position of [1, null]) {
      expect(said({ kind: 'waiting', position })).toEqual(getting);
      expect(said({ kind: 'waiting', position }, { waitedMs: BUSY_TEXT_AFTER_MS - 1 })).toEqual(getting);
    }
  });

  it('says "busy" and the place in line when there really is a queue', () => {
    expect(said({ kind: 'waiting', position: 2 }, { waitedMs: 0 })).toEqual(['Wait', 'Live translation is busy. You are number 2 in line.']);
    expect(said({ kind: 'waiting', position: 7 }, { waitedMs: 60_000 })).toEqual(['Wait', 'Live translation is busy. You are number 7 in line.']);
    expect(said({ kind: 'waiting', position: 1 }, { waitedMs: BUSY_TEXT_AFTER_MS })).toEqual(['Wait', 'Live translation is busy. You are next.']);
    expect(said({ kind: 'waiting', position: null }, { waitedMs: BUSY_TEXT_AFTER_MS })).toEqual(['Wait', 'Live translation is busy.']);
  });

  it('never says "busy" to a person who is alone, before 20 seconds', () => {
    for (let waitedMs = 0; waitedMs < BUSY_TEXT_AFTER_MS; waitedMs += 1_000) {
      expect(said({ kind: 'waiting', position: 1 }, { waitedMs }).join(' ')).not.toMatch(/busy/i);
    }
  });

  it('tells the person when to sign', () => {
    expect(said({ kind: 'ready' })).toEqual(['Sign now', 'Live English is on. Take your time.']);
    expect(said({ kind: 'signing' })).toEqual(['Signing', 'We see you signing.']);
    expect(said({ kind: 'recording' })).toEqual(['Sign now', 'Your video is recording. We translate it after you stop.']);
  });

  it('does not say that live English is on while it stands still', () => {
    expect(said({ kind: 'ready' }, { frozen: true })).toEqual(['Sign now', 'Your video is still recording.']);
    expect(said({ kind: 'ready' }, { frozen: true, sample: true })).toEqual(['Watch now', 'The sample is still being recorded.']);
  });

  it('says what happens after Stop', () => {
    expect(said({ kind: 'finalizing' })).toEqual(['Finishing', 'A long story can take 15 seconds.']);
    expect(said({ kind: 'finalizing' }, { saving: true })).toEqual(['Finishing', 'A long story can take 15 seconds.']);
    expect(said({ kind: 'done' }, { saving: true })).toEqual(['Saving', 'Saving your book…']);
    expect(said(failed(true), { saving: true })).toEqual(['Saving', 'Saving your book…']);
    expect(said({ kind: 'done' })).toEqual(['Finished', 'Recording finished.']);
  });

  it('does not claim success when the recording merely finished', () => {
    const d = describeSession({ kind: 'done' });
    expect(d.icon).not.toBe('✓');
    expect(`${d.label} ${d.hint}`).not.toMatch(/saved/i);
  });

  it('explains a failure and the way out, and tells a failed start from a story that was cut off', () => {
    expect(said(failed(false, 'Live translation is busy. Try again later.')))
      .toEqual(['Live translation did not start', 'Live translation is busy. Try again later.']);
    expect(said(failed(true)))
      .toEqual(['Live translation stopped', 'The live connection was lost. Your video is still recording. Press "Save what I have".']);
  });

  it('does not point at a button that is not there after a failed start', () => {
    expect(said(failed(false)).join(' ')).not.toMatch(/Save what I have|still recording/);
  });

  it('does not contradict a save error or a recorder failure', () => {
    for (const state of [{ kind: 'done' } as const, failed(true)]) {
      expect(said(state, { saveError: true })).toEqual(['Not saved yet', 'Stopped. Your story is not saved yet.']);
      expect(said(state, { recordingFailed: true })).toEqual(['Not saved', 'Stopped. This story could not be saved.']);
      expect(said(state, { recordingFailed: true, saveError: true })).toEqual(['Not saved', 'Stopped. This story could not be saved.']);
      expect(describeSession(state, { recordingFailed: true }).icon).not.toBe('■');
      expect(said(state, { saving: true, saveError: true })).toEqual(['Saving', 'Saving your book…']);
    }
  });

  it('on the sample page, does not talk as if the reader were signing at a camera', () => {
    const sample = true;
    expect(said({ kind: 'idle' }, { sample, camera: 'opening' })).toEqual(['Loading the sample…', '']);
    expect(said({ kind: 'idle' }, { sample, camera: 'error' })).toEqual(['Not ready', '']);
    expect(said({ kind: 'idle' }, { sample, camera: 'ready' })).toEqual(['Ready', 'Press Start. Then the sample signer signs here.']);
    expect(said({ kind: 'ready' }, { sample })).toEqual(['Watch now', 'IRIS 5 is reading the signing live.']);
    expect(said({ kind: 'signing' }, { sample })).toEqual(['Signing', 'We see the sample signer.']);
    expect(said({ kind: 'recording' }, { sample })).toEqual(['Watch now', 'The sample signer is signing. We translate the video after it ends.']);
    expect(said(failed(true), { sample }))
      .toEqual(['Live translation stopped', 'The live connection was lost. The sample is still being recorded. Press "Save what I have".']);
  });
  it('on the sample page, says the same as always about live translation and saving', () => {
    const states: SessionState[] = [
      { kind: 'requesting' }, { kind: 'connecting' }, { kind: 'waiting', position: 1 }, { kind: 'waiting', position: 3 },
      { kind: 'finalizing' }, { kind: 'done' }, failed(false),
    ];
    const saving = [{ saving: true }, { saveError: true }, { recordingFailed: true }];
    for (const opts of [{}, { waitedMs: BUSY_TEXT_AFTER_MS }, ...saving]) {
      for (const s of states) expect(describeSession(s, { ...opts, sample: true })).toEqual(describeSession(s, opts));
    }
    for (const opts of saving) expect(describeSession(failed(true), { ...opts, sample: true })).toEqual(describeSession(failed(true), opts));
  });

  it('gives every state an icon and a label, and a hint wherever the copy has one', () => {
    const states: SessionState[] = [
      { kind: 'idle' }, { kind: 'requesting' }, { kind: 'connecting' }, { kind: 'waiting', position: null }, { kind: 'waiting', position: 3 },
      { kind: 'ready' }, { kind: 'signing' }, { kind: 'recording' }, { kind: 'finalizing' }, { kind: 'done' }, failed(false), failed(true),
    ];
    for (const s of states) {
      for (const waitedMs of [0, BUSY_AFTER_MS, BUSY_TEXT_AFTER_MS]) {
        const d = describeSession(s, { waitedMs });
        expect(d.icon).not.toBe('');
        expect(d.label).not.toBe('');
        expect(d.hint).not.toBe('');
      }
    }
  });
});

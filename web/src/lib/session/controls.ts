import { BUSY_AFTER_MS } from '@/lib/config';
import { refusalOf, type Refusal, type SessionState } from './machine';

export type Control = 'start' | 'cancel' | 'recordOnly' | 'recordForYourself' | 'retryLive' | 'stop' | 'saveSoFar';

export const CONTROL_LABEL: Record<Control, string> = {
  start: 'Start',
  cancel: 'Cancel',
  recordOnly: 'Sign now, translate after I stop',
  recordForYourself: 'Record and write the pages yourself',
  retryLive: 'Try again',
  stop: 'Stop and make my book',
  saveSoFar: 'Save what I have',
};
/** On the sample page, the reader is not the one who signs. */
export const SAMPLE_CONTROL_LABEL: typeof CONTROL_LABEL = { ...CONTROL_LABEL, recordOnly: 'Play the sample now, translate it after' };

const AFTER_REFUSAL: Record<Refusal, Control[]> = {
  retry: ['retryLive', 'recordOnly'],
  liveOnly: ['recordOnly'],
  off: ['recordForYourself'],
};

/** What the person can press. Every state before the story starts has a way on, so nothing is a dead end. */
export function storyControls(o: { state: SessionState; waitedMs: number; hasCamera: boolean; saving: boolean }): Control[] {
  if (o.saving) return [];
  switch (o.state.kind) {
    case 'idle': return o.hasCamera ? ['start'] : [];
    case 'requesting':
    case 'connecting':
    case 'waiting': return o.waitedMs >= BUSY_AFTER_MS ? ['recordOnly', 'cancel'] : ['cancel'];
    case 'ready':
    case 'signing':
    case 'recording': return ['stop'];
    case 'failed': return o.state.storyStarted ? ['saveSoFar'] : AFTER_REFUSAL[refusalOf(o.state.code)];
    case 'finalizing':
    case 'done': return [];
  }
}

/** Would leaving now lose a story? True from the story's start until the book is saved. */
export function isAtRisk(o: {
  state: SessionState; saving: boolean; pendingSave: boolean; saved: boolean; recordingFailed?: boolean;
}): boolean {
  if (o.saved || o.recordingFailed) return false;
  if (o.saving || o.pendingSave) return true;
  switch (o.state.kind) {
    case 'ready':
    case 'signing':
    case 'recording':
    case 'finalizing': return true;
    case 'failed': return o.state.storyStarted;
    default: return false;
  }
}

/** Can live English still arrive? If not, an empty caption strip would promise something that never comes. */
export function captionsComing({ kind }: SessionState): boolean {
  return kind !== 'recording' && kind !== 'finalizing' && kind !== 'done' && kind !== 'failed';
}

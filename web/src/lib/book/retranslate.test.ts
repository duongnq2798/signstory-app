import { describe, expect, it } from 'vitest';
import { canRetranslate } from './retranslate';
import type { Book } from './types';

const live: Book = {
  id: 'b', title: 'Story', source: 'live', status: 'draft', createdAt: 1, videoId: 'v',
  recordingMime: 'video/mp4', durationMs: 9000, models: { final: 'iris.5.view', interim: 'iris.5.glimpse' }, live: 'complete',
};
const offer = (over: Partial<Book> = {}, hasVideo = true) => canRetranslate({ ...live, ...over }, hasVideo);

describe('canRetranslate', () => {
  it('is needed when live translation gave no complete text', () => {
    expect(offer({ live: 'not_started' })).toBe('needed');
    expect(offer({ live: 'partial' })).toBe('needed');
    expect(offer({ live: 'partial', status: 'approved' })).toBe('needed'); // an older book kept the sentences it had
  });
  it('is optional for every other live book', () => {
    expect(offer()).toBe('optional');
    expect(offer({ live: undefined })).toBe('optional'); // saved before books said how live translation went
  });
  it('is not offered once a teacher has approved the book', () => {
    expect(offer({ status: 'approved' })).toBeNull();
    expect(offer({ status: 'approved', live: undefined })).toBeNull();
  });
  it('is never offered for a book made without AI', () => {
    for (const how of ['not_started', undefined] as const) expect(offer({ live: how, noAi: true })).toBeNull();
  });
  it('is not offered without a video, for an upload, or a second time', () => {
    for (const how of ['not_started', 'partial', 'complete', undefined] as const) {
      expect(offer({ live: how }, false)).toBeNull();
      expect(offer({ live: how, source: 'upload' })).toBeNull();
      expect(offer({ live: how, models: { final: 'iris.5.gaze' } })).toBeNull();
    }
  });
});

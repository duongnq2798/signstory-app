import { describe, expect, it } from 'vitest';
import { parseServerEvent } from './events';

describe('MOCKED: parseServerEvent', () => {
  it('parses a continuous delta, converting seconds to ms and keeping status', () => {
    expect(parseServerEvent({
      type: 'slr.transcript.delta', event_id: 'evt_1', item_id: 'item_1', model: 'iris.5.view', text: 'Yes, you can export your data',
      segments: [
        { id: 'seg_a', start: 0, end: 4.533, status: 'final', text: 'Yes, you can export' },
        { id: 'seg_b', start: 4.533, end: 7.467, status: 'tentative', text: 'your data' },
      ],
    })).toEqual({
      type: 'transcript', final: false, itemId: 'item_1', text: 'Yes, you can export your data', confidence: null,
      segments: [
        { id: 'seg_a', startMs: 0, endMs: 4533, text: 'Yes, you can export', status: 'final' },
        { id: 'seg_b', startMs: 4533, endMs: 7467, text: 'your data', status: 'tentative' },
      ],
    });
  });
  it('parses done as all-final with confidence', () => {
    const e = parseServerEvent({ type: 'slr.transcript.done', item_id: 'item_1', text: 'Hi.', confidence: 0.65,
      segments: [{ id: 'seg_a', start: 0.6, end: 2.4, text: 'Hi.' }] });
    expect(e).toEqual({ type: 'transcript', final: true, itemId: 'item_1', text: 'Hi.', confidence: 0.65,
      segments: [{ id: 'seg_a', startMs: 600, endMs: 2400, text: 'Hi.', status: 'final' }] });
  });
  it('defaults delta segments without status to tentative and drops malformed segments', () => {
    const e = parseServerEvent({ type: 'slr.transcript.delta', item_id: 'i', text: '', segments: [{ id: 's', start: 0, end: 1, text: 'a' }, { id: 1 }] });
    expect(e && e.type === 'transcript' && e.segments).toEqual([{ id: 's', startMs: 0, endMs: 1000, text: 'a', status: 'tentative' }]);
  });
  it('parses session and activity events', () => {
    expect(parseServerEvent({ type: 'session.waiting', queue_position: 2 })).toEqual({ type: 'waiting', position: 2 });
    expect(parseServerEvent({ type: 'session.waiting', queue_position: null })).toEqual({ type: 'waiting', position: null });
    expect(parseServerEvent({ type: 'session.admitted', session: { id: 'call_1' } })).toEqual({ type: 'admitted', callId: 'call_1' });
    expect(parseServerEvent({ type: 'slr.started', client_event_id: 'evt_x' })).toEqual({ type: 'slrStarted' });
    expect(parseServerEvent({ type: 'sign_activity_detection.activity', state: 'signing' })).toEqual({ type: 'activity', state: 'signing' });
    expect(parseServerEvent({ type: 'session.ended', reason: 'hung_up' })).toEqual({ type: 'ended', reason: 'hung_up' });
  });
  it('parses errors with fatal flag', () => {
    expect(parseServerEvent({ type: 'error', fatal: true, error: { type: 'api_error', code: 'quota_exceeded', message: 'Out', param: null } }))
      .toEqual({ type: 'error', code: 'quota_exceeded', message: 'Out', fatal: true });
  });
  it('returns null for unknown, irrelevant or malformed events', () => {
    expect(parseServerEvent({ type: 'usage.update', usage: { input_seconds: 3 } })).toBeNull();
    expect(parseServerEvent({ type: 'slr.transcript.delta' })).toBeNull();
    expect(parseServerEvent({ type: 'sign_activity_detection.activity', state: 'dancing' })).toBeNull();
    expect(parseServerEvent('nope')).toBeNull();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetAllTyping, forgetAllTypingOf, forgetTyping, keepTyping, unsavedTyping } from './unsaved';

function storage(refuses = false) {
  const kept = new Map<string, string>();
  const or = <T,>(run: () => T) => { if (refuses) throw new Error('refused'); return run(); };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => or(() => kept.get(k) ?? null), setItem: (k: string, v: string) => or(() => kept.set(k, v)), removeItem: (k: string) => or(() => kept.delete(k)),
  });
  return kept;
}
afterEach(() => vi.unstubAllGlobals());

describe('words that are not saved yet', () => {
  it('keeps the newest text of every page until it is forgotten', () => {
    const kept = storage();
    expect(unsavedTyping('p1')).toBeUndefined();
    keepTyping('p1', 'My gran');
    keepTyping('p1', 'My grandma');
    keepTyping('p2', '');
    expect([unsavedTyping('p1'), unsavedTyping('p2')]).toEqual(['My grandma', '']);
    forgetTyping(['p2', 'p3']);
    expect(unsavedTyping('p1')).toBe('My grandma');
    forgetTyping(['p1']);
    expect(kept.size).toBe(0);
    keepTyping('p1', 'My gran');
    forgetAllTyping();
    expect(unsavedTyping('p1')).toBeUndefined();
  });
  it('forgets every field of a deleted book, and only its own', () => {
    const kept = storage();
    for (const place of ['p1', 'p1:words', 'book:name', 'p10:words']) keepTyping(place, 'MOCKED');
    forgetTyping(['p1']);
    expect(unsavedTyping('p1:words')).toBe('MOCKED');
    forgetAllTypingOf(['book', 'p1']);
    expect(JSON.parse([...kept.values()][0])).toEqual({ 'p10:words': 'MOCKED' });
  });
  it('is quiet when the browser refuses, and when something else stands there', () => {
    storage(true);
    keepTyping('p1', 'a');
    forgetTyping(['p1']);
    forgetAllTyping();
    expect(unsavedTyping('p1')).toBeUndefined();
    const kept = storage();
    for (const other of ['not JSON', '7', 'null', '{"p1":1}']) { kept.set('signstory-typing', other); expect(unsavedTyping('p1')).toBeUndefined(); }
  });
});

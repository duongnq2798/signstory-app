import { describe, expect, it } from 'vitest';
import { takesOver } from './takesOver';

const rests = { waits: false, justSaved: false };

describe('takesOver', () => {
  it('takes the words that another window has put into the box, also right after a save that kept both', () => {
    expect(takesOver('We looked.', 'We looked. Thea found him.', rests)).toBe(true);
    expect(takesOver('We looked.', 'We looked. Thea found him.', { waits: false, justSaved: true })).toBe(true);
    expect(takesOver('', 'Thea found him.', rests)).toBe(true);
  });
  it('leaves the box alone while somebody types, for a space or a line break, and when they have just emptied it', () => {
    expect(takesOver('We looked', 'We looked. Thea found him.', { waits: true, justSaved: false })).toBe(false);
    expect(takesOver('We \nlooked ', 'We looked', rests)).toBe(false);
    expect(takesOver('', 'The words in ink.', { waits: false, justSaved: true })).toBe(false);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { draftLines } from './draftLines';

describe('draftLines', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives one line per sentence', () => {
    expect(draftLines('My dog ran away. I looked everywhere!  Did he come home?'))
      .toEqual(['My dog ran away.', 'I looked everywhere!', 'Did he come home?']);
  });
  it('gives the unfinished last sentence its own line', () => {
    expect(draftLines('My dog ran away. I look')).toEqual(['My dog ran away.', 'I look']);
  });
  it('gives no empty lines', () => {
    expect(draftLines('')).toEqual([]);
    expect(draftLines(' \n ')).toEqual([]);
    expect(draftLines('  My dog ran away.\n\n')).toEqual(['My dog ran away.']);
  });
  it('gives the whole text as one line in a browser without Intl.Segmenter', () => {
    vi.stubGlobal('Intl', Object.create(Intl, { Segmenter: { value: undefined } }));
    expect(draftLines(' My dog ran away. I looked everywhere. ')).toEqual(['My dog ran away. I looked everywhere.']);
    expect(draftLines(' ')).toEqual([]);
  });
});

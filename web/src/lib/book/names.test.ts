import { describe, expect, it } from 'vitest';
import { nameOf } from './names';

describe('nameOf', () => {
  it('uses the name on the cover', () => {
    expect(nameOf({ authorNickname: ' Maya ' })).toEqual({ name: 'Maya', Name: 'Maya', of: "Maya's", Of: "Maya's" });
  });

  it('says "the student" without a name and on a sample book', () => {
    const nobody = { name: 'the student', Name: 'The student', of: "the student's", Of: "The student's" };
    expect(nameOf({})).toEqual(nobody);
    expect(nameOf({ authorNickname: '  ' })).toEqual(nobody);
    expect(nameOf({ authorNickname: 'Maya', sample: true })).toEqual(nobody);
  });
});

import { describe, expect, it } from 'vitest';
import { sentencesOf } from './sentences';

describe('sentencesOf', () => {
  it.each([
    ['We had soup. I helped! Was it good? Yes.', ['We had soup.', 'I helped!', 'Was it good?', 'Yes.']],
    ['He came.  \n 3 dogs came, too.', ['He came.', '3 dogs came, too.']],
    ['We had a cat. Émile fed it.', ['We had a cat.', 'Émile fed it.']],
    ['I didn’t. Then I did.', ['I didn’t.', 'Then I did.']],
    ['It cost 7. Then we left.', ['It cost 7.', 'Then we left.']],
    ['Hello', ['Hello']],
    [' ', []],
  ])('cuts %j', (text, sentences) => expect(sentencesOf(text)).toEqual(sentences));

  it.each([
    'We saw Dr. Lee.', 'Mr. Brown and Mrs. Brown met Ms. Hill.', 'We live in St. Paul.', 'My friend J. Smith came.', 'It was 7 p.m. On the clock.',
    'It cost 3.50 there.', 'He said wait... and left.', 'Stop!Now.',
  ])('leaves %j whole', (text) => expect(sentencesOf(text)).toEqual([text]));
});

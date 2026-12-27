/** "Dr. Lee", "St. Mary" and "J. Smith" go on after their point. */
const SHORT_WORD = /(?:^|[^\p{L}\p{N}'’])(?:Dr|Mrs?|Ms|St|\p{L})\.$/u;

const ends = (word: string) => /[.!?]$/.test(word) && !SHORT_WORD.test(word);
const begins = (word: string) => /^[\p{Lu}\p{N}]/u.test(word);

/** The sentences of a text. Joined with a space they are the text again. */
export function sentencesOf(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  return words.reduce<string[]>((all, word, i) => {
    if (i === 0 || (ends(words[i - 1]) && begins(word))) return [...all, word];
    return [...all.slice(0, -1), `${all.at(-1)} ${word}`];
  }, []);
}

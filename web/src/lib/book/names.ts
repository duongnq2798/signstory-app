/** How the screens speak of the student. Nobody signed a sample book in person, so it never shows a name. */
export type Names = { name: string; Name: string; of: string; Of: string };

export function nameOf(book: { authorNickname?: string; sample?: true }): Names {
  const nickname = book.sample ? undefined : book.authorNickname?.trim();
  if (!nickname) return { name: 'the student', Name: 'The student', of: "the student's", Of: "The student's" };
  return { name: nickname, Name: nickname, of: `${nickname}'s`, Of: `${nickname}'s` };
}

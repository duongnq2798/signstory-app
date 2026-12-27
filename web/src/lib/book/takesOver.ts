import { sameText } from './review';

/**
 * Another window can change the words of a box that is open here, for example when it merges two pages. The box takes them over
 * when nothing in it waits to be saved: the next letter would erase them. What somebody has just emptied stays empty.
 */
export const takesOver = (text: string, stored: string, { waits, justSaved }: { waits: boolean; justSaved: boolean }): boolean =>
  !waits && !sameText(text, stored) && !(justSaved && !text.trim());

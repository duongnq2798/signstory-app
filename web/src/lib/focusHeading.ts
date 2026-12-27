/** For a new screen that no link has opened: a keyboard and a screen reader go on from its heading, and nothing scrolls. */
export function focusHeading(within: ParentNode | null): HTMLElement | null {
  const heading = within?.querySelector('h1') ?? null;
  if (!heading) return null;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  return heading;
}

/** The book that this tab has just made. Its first screen opens by itself, so it takes the focus. */
let made: string | null = null;
export const bookOpensByItself = (id: string) => { made = id; };
export function hasOpenedByItself(id: string): boolean {
  const did = made === id;
  if (did) made = null;
  return did;
}

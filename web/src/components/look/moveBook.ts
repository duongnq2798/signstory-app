import { edgesOf, lookOf, type Laid } from '@/lib/book/turning';

/** The outline of a leaf by its slope, as in globals.css. */
const OUTLINE = {
  clip: (dip: number) => `polygon(0 0, 100% ${dip}%, 100% ${100 - dip}%, 0 100%)`,
  words: (dip: number) => `polygon(0 ${dip}%, 100% 0, 100% 100%, 0 ${100 - dip}%)`,
};
/** What `layLeaves` sets on a leaf and on its content. */
const SET = ['translate', 'width', 'clip-path', '--bend', '--bars', 'opacity'];
const stripOf = (el: HTMLElement) => el.querySelector<HTMLElement>(':scope > .book-strip')!;
const partsOf = (el: HTMLElement) => el.querySelectorAll<HTMLElement>('.book-leaf, .book-in, .book-board, .book-shadow');

/** Puts the whole strip where it is at one moment of a movement, on a wide screen. `leaf` is the width of an open leaf in px. */
export function layLeaves(el: HTMLElement, { start, beside, closed, widths }: Laid, leaf: number, opening: boolean) {
  const edges = edgesOf(widths);
  const px = (length: number) => `${(length * leaf).toFixed(2)}px`;
  const strip = stripOf(el);
  strip.style.setProperty('--book-start', `${start}`);
  strip.style.setProperty('--book-beside', `${beside}`);
  strip.style.setProperty('--book-closed', `${closed}`);

  for (const part of partsOf(el)) {
    const { style, dataset } = part;
    if (part.matches('.book-board')) style.translate = px(edges[widths.length]);
    else if (part.matches('.book-shadow')) style.width = `calc(${px(edges[widths.length])} + var(--under-cover) + 2px)`;
    else if (part.matches('.book-in')) style.opacity = `${lookOf(widths[Number(part.parentElement?.dataset.leaf)], opening).content}`;
    else {
      const i = Number(dataset.leaf);
      const { bend, dip, bars } = lookOf(widths[i]);
      style.translate = px(edges[i]);
      style.width = px(Math.min(widths[i] + 0.6 / leaf, 9 * widths[i]));
      style.clipPath = OUTLINE[dataset.side as keyof typeof OUTLINE](dip);
      style.setProperty('--bend', `${bend}`);
      style.setProperty('--bars', `${bars}`);
    }
  }
}

/** Gives the strip back to the styles, which have it in the same place. `flat` is the open book. */
export function letGo(el: HTMLElement, flat: Laid) {
  const strip = stripOf(el);
  strip.style.setProperty('--book-start', `${flat.start}`);
  strip.style.setProperty('--book-beside', `${flat.beside}`);
  strip.style.removeProperty('--book-closed');
  for (const { style } of partsOf(el)) SET.forEach((name) => style.removeProperty(name));
}

const LIFT = { duration: 360, easing: 'cubic-bezier(.45, .05, .2, 1)' };
const FADE_MS = 160;
/** Out of the window at the top, also when the book stands so low that it ends below the window. */
const awayOf = (el: HTMLElement) => `translateY(${-Math.max(innerHeight, el.getBoundingClientRect().bottom)}px)`;

// A phone has its own ways. Each returns its movements, the longest one first.

/** The old words, `copy`, lie over the new ones and fade out. */
export function fadePage(el: HTMLElement, copy: HTMLElement | undefined): Animation[] {
  if (copy) el.querySelector('.book-open > [data-side="words"]')?.append(copy);
  return [(copy ?? el).animate({ opacity: [1, copy ? 0 : 1] }, FADE_MS)];
}

/** The closed book, `copy`, is lifted off the page that already lies under it. */
export function liftBook(el: HTMLElement, copy: HTMLElement): Animation[] {
  el.append(copy);
  return [copy.animate({ transform: ['none', awayOf(el)] }, LIFT), stripOf(el).animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease-out' })];
}

/** The closed book comes down on the page, `copy`. */
export function lowerBook(el: HTMLElement, copy: HTMLElement): Animation[] {
  el.prepend(copy);
  return [stripOf(el).animate({ transform: [awayOf(el), 'none'] }, LIFT), copy.animate({ opacity: [1, 0] }, LIFT)];
}

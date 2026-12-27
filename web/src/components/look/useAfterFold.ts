import { useCallback, useEffect, useRef } from 'react';

export const FOLD_MS = 300;

const folding = (list: HTMLElement) =>
  list.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && (a.effect as KeyframeEffect).target?.closest('.page-row'));

/**
 * Two readings and their four answers need the whole room under a pinned picture, so the folded pages above go out of view.
 * False where that is not so: another page, or a picture beside the words.
 */
export function underStage(row: HTMLElement): boolean {
  const stage = document.querySelector('[data-stage]')?.getBoundingClientRect();
  if (!stage || stage.width <= innerWidth / 1.5 || !row.querySelector('[data-size="pick"]')) return false;
  scrollBy({ top: row.getBoundingClientRect().top - stage.height, behavior: 'instant' });
  return true;
}

/**
 * First the page folds, then the clip plays: nothing moves beside a person who signs. Call it in the press that opens another
 * row. A clip that plays pauses at once, the row (`into`) stays in view while the list moves, and `then` runs when everything
 * is still. A press before that ends the movement at once; one on the picture also takes the place of `then`.
 * Calling it again, or leaving the screen, drops what was waiting.
 */
export function useAfterFold() {
  const drop = useRef(() => {});
  useEffect(() => () => drop.current(), []);

  return useCallback((list: HTMLElement | null, into: () => HTMLElement | null, then?: () => void) => {
    drop.current();
    document.querySelectorAll('video').forEach((v) => v.pause());
    if (!list) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      removeEventListener('pointerdown', press, true);
      removeEventListener('keydown', press, true);
    };
    const press = (e: Event) => {
      folding(list).forEach((a) => a.finish());
      if ((e.target as Element).closest?.('[data-stage]')) stop();
    };
    const look = () => {
      const row = into();
      if (row && !underStage(row)) {
        row.scrollIntoView({ block: 'nearest' });
        row.querySelector('[tabindex="-1"]')?.scrollIntoView({ block: 'nearest' }); // the heading, when the row is higher than the window
      }
      if ((still || performance.now() - start >= FOLD_MS) && !folding(list).some((a) => a.playState === 'running')) {
        stop();
        then?.();
      } else frame = requestAnimationFrame(look);
    };
    drop.current = stop;
    addEventListener('pointerdown', press, true);
    addEventListener('keydown', press, true);
    frame = requestAnimationFrame(look);
  }, []);
}

import { describe, expect, it, vi } from 'vitest';
import { guardBack, guardUnload } from './useLeaveGuard';

/** Node's own Event has a read-only returnValue; a browser's BeforeUnloadEvent does not. */
class Unload extends Event {
  override returnValue: unknown = '';
  constructor() { super('beforeunload', { cancelable: true }); }
}
const leave = (page: EventTarget) => { const e = new Unload(); page.dispatchEvent(e); return e; };

describe('guardUnload', () => {
  it('makes the browser ask before the page goes away, in old and new browsers', () => {
    const page = new EventTarget();
    guardUnload(page);
    expect(leave(page).defaultPrevented).toBe(true);
    expect(leave(page).returnValue).toBe(true);
  });
  it('stops asking once it is released', () => {
    const page = new EventTarget();
    guardUnload(page)();
    expect(leave(page).defaultPrevented).toBe(false);
  });
});

describe('guardBack', () => {
  const go = (navigation: EventTarget, navigationType: string, cancelable = true) => {
    const e = Object.assign(new Event('navigate', { cancelable }), { navigationType });
    navigation.dispatchEvent(e);
    return e;
  };
  it('holds Back and Forward inside the app, and asks', () => {
    const navigation = new EventTarget();
    const ask = vi.fn();
    guardBack(navigation, ask);
    expect(go(navigation, 'traverse').defaultPrevented).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it.each(['push', 'replace', 'reload'])('lets a %s through, because the app or beforeunload has asked already', (type) => {
    const navigation = new EventTarget();
    const ask = vi.fn();
    guardBack(navigation, ask);
    expect(go(navigation, type).defaultPrevented).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
  it('asks nothing when the browser will leave anyway', () => {
    const navigation = new EventTarget();
    const ask = vi.fn();
    guardBack(navigation, ask);
    go(navigation, 'traverse', false);
    expect(ask).not.toHaveBeenCalled();
  });
  it('stops once it is released, and does nothing in a browser without the Navigation API', () => {
    const navigation = new EventTarget();
    const ask = vi.fn();
    guardBack(navigation, ask)();
    expect(go(navigation, 'traverse').defaultPrevented).toBe(false);
    expect(() => guardBack(undefined, ask)()).not.toThrow();
  });
});

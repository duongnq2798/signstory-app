import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WHOLE_STORY, clipOf } from '@/lib/clip';
import { ClipButton, ClipRow } from './ClipButton';
import { ClipStage, StageLayout } from './ClipStage';
import type { ClipPlayer } from './useClipPlayer';

const PAGE_3 = clipOf({ startMs: 4_000, endMs: 6_000 }, 2, 'p-3');
const nothing = () => {};
const player = (over: Partial<ClipPlayer> = {}): ClipPlayer => ({
  videoRef: { current: null }, videoProps: {}, clip: null, playing: false, waiting: false, ready: true, slow: false, repeat: false, trouble: null,
  play: nothing, show: nothing, toggle: nothing, again: nothing, setSlow: nothing, setRepeat: nothing, currentMs: () => 0, ...over,
});
const stage = (over: Partial<ClipPlayer> = {}, src: string | null = 'blob:mocked', children?: ReactNode) =>
  renderToStaticMarkup(<ClipStage player={player(over)} src={src} label="Your signed story">{children}</ClipStage>);

type Named = { name: string; text: string; tag: string; icons: number };
/** Every button with the name a screen reader says and the words on it. */
const buttons = (html: string): Named[] => [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, tag, inner]) => {
  const text = inner.replace(/<[^>]+>/g, '').trim();
  return { tag, text, name: /aria-label="([^"]*)"/.exec(tag)?.[1] ?? text, icons: inner.match(/<svg/g)?.length ?? 0 };
});
const names = (html: string) => buttons(html).map((b) => b.name);

describe('MOCKED: the picture', () => {
  it('is muted and inline, and the browser puts no controls on the hands', () => {
    const video = /<video[^>]*>/.exec(stage())?.[0] ?? '';
    expect(video).toContain('src="blob:mocked"');
    expect(video).toContain('aria-label="Your signed story"');
    expect(video).toMatch(/muted/);
    expect(video).toMatch(/playsinline/i);
    expect(video).not.toMatch(/controls/);
    expect(video).toMatch(/disablepictureinpicture/i); // Edge and Firefox put a button for it on the picture
  });
  it('has its size before the video loads, and never crops an upright one', () => {
    expect(stage()).toContain('aspect-4/3');
    expect(stage()).toContain('object-contain');
  });
  it('has its buttons and the line under it, never on it', () => {
    const html = stage();
    expect(html.indexOf('aria-hidden="true"')).toBeGreaterThan(html.indexOf('</video>'));
    expect(html.indexOf('<button')).toBeGreaterThan(html.indexOf('</video>'));
    expect(html).not.toContain('absolute');
  });
  it('lies in raspberry cloth with a plain edge: no seam, no dashes beside moving hands', () => {
    expect(stage()).toContain('bg-cloth');
    expect(stage()).not.toMatch(/dashed|dotted|outline-white/);
  });
  it('gives the screen one line under the buttons', () => {
    const html = stage({}, 'blob:mocked', 'Page 3 of 6');
    expect(html.indexOf('Page 3 of 6')).toBeGreaterThan(html.lastIndexOf('</button>'));
  });
});

describe('MOCKED: the buttons of the stage', () => {
  it('play the whole story before a clip is chosen', () => {
    expect(buttons(stage()).map((b) => b.text)).toEqual(['Play', 'Again', 'Slow', 'Loop']);
    expect(names(stage())).toEqual(['Play the whole story', 'Start the whole story again', 'Slow', 'Loop']);
  });
  it('carry the name of the clip', () => {
    expect(names(stage({ clip: PAGE_3 }))).toEqual(['Play page 3 here', 'Start page 3 again', 'Slow', 'Loop']);
    const [first] = buttons(stage({ clip: PAGE_3, playing: true }));
    expect(first).toMatchObject({ text: 'Pause', name: 'Pause page 3' });
  });
  it('keep the words on them inside the name, so that speech control finds them', () => {
    for (const over of [{}, { clip: PAGE_3 }, { clip: PAGE_3, playing: true }]) {
      for (const b of buttons(stage(over))) expect(b.name.toLowerCase()).toContain(b.text.toLowerCase());
    }
  });
  it('say which toggles are on', () => {
    const pressed = (html: string) => buttons(html).map((b) => /aria-pressed="(\w+)"/.exec(b.tag)?.[1]);
    expect(pressed(stage())).toEqual([undefined, undefined, 'false', 'false']);
    expect(pressed(stage({ slow: true }))).toEqual([undefined, undefined, 'true', 'false']);
    expect(pressed(stage({ repeat: true }))).toEqual([undefined, undefined, 'false', 'true']);
  });
  it('are all at least 44 px high', () => {
    for (const b of buttons(stage())) expect(b.tag).toContain('min-h-11');
  });
  it('never change their size: a check mark takes the place of the icon', () => {
    const icons = (html: string) => buttons(html).map((b) => b.icons);
    expect(icons(stage({ slow: true, repeat: true }))).toEqual(icons(stage()));
  });
  it('do not shrink under the finger, because nothing moves beside a clip that plays', () => {
    for (const b of buttons(stage())) expect(b.tag).toContain('data-still');
  });
});

describe('MOCKED: waiting for the picture', () => {
  const waiting = { clip: PAGE_3, playing: true, waiting: true };
  const button = (over: Partial<ClipPlayer>) => renderToStaticMarkup(<ClipButton player={player(over)} clip={PAGE_3} />);
  it('shows in the line under the picture, which stands still for a person who wants less motion', () => {
    expect(stage(waiting)).toMatch(/aria-busy="true".*animate-pulse/);
    expect(stage(waiting)).toContain('motion-reduce:animate-none');
    expect(stage({ ...waiting, waiting: false })).not.toMatch(/aria-busy|animate-pulse/);
  });
  it('can be ended, and the sentence does not say "Playing" before its clip plays', () => {
    expect(names(stage(waiting))[0]).toBe('Pause page 3');
    expect(buttons(button(waiting))).toMatchObject([{ text: 'Play', name: 'Play page 3' }]);
    expect(button(waiting)).toContain('aria-current="true"');
  });
});

describe('MOCKED: a stage without a picture', () => {
  it('says that the video is not on this device', () => {
    const html = stage({}, null);
    expect(html).toContain('The video for this story is not on this device.');
    expect(html).not.toMatch(/<button|<video/);
  });
  it('says that this browser cannot play it, as an alert', () => {
    const html = stage({ trouble: 'browser' });
    expect(html).toMatch(/role="alert"[^>]*>(<svg.*?<\/svg>)?This browser cannot play the video\. Try Chrome or Edge\./);
    expect(html).not.toMatch(/<button|<video/);
  });
  it('does not blame the browser when the video did not come, and offers one thing: to try again', () => {
    const html = stage({ clip: PAGE_3, trouble: 'line' });
    expect(html).toMatch(/role="alert"[^>]*>(<svg.*?<\/svg>)?We could not load the video\./);
    expect(html).not.toContain('This browser');
    expect(names(html)).toEqual(['Try again']);
    expect(html).toMatch(/<div hidden=""[^>]*>.*<video/); // it stays in the page, so that it can load again
  });
  it('is an empty mount, so that the words stay where they are', () => {
    for (const html of [stage({}, null), stage({ trouble: 'browser' })]) expect(html).toMatch(/bg-cloth.*bg-stone/);
  });
});

describe('MOCKED: a browser that can only play the video from its start', () => {
  const over: Partial<ClipPlayer> = { clip: WHOLE_STORY, trouble: 'jump' };
  it('keeps the picture and says what is missing', () => {
    expect(stage(over)).toMatch(/role="alert"[^>]*>This browser can only play the whole story\./);
    expect(names(stage(over))).toEqual(['Play the whole story', 'Start the whole story again', 'Slow', 'Loop']);
    expect(stage(over)).not.toContain('hidden=""');
  });
});

describe('MOCKED: the button of a sentence', () => {
  const button = (over: Partial<ClipPlayer> = {}) => renderToStaticMarkup(<ClipButton player={player(over)} clip={PAGE_3} />);

  it('is called after its page, and says "Playing" only while its clip plays', () => {
    expect(buttons(button())).toMatchObject([{ text: 'Play', name: 'Play page 3' }]);
    expect(buttons(button({ clip: PAGE_3, playing: true }))).toMatchObject([{ text: 'Playing', name: 'Playing page 3' }]);
    expect(buttons(button({ clip: PAGE_3 }))).toMatchObject([{ text: 'Play', name: 'Play page 3' }]);
    expect(buttons(button({ clip: { ...PAGE_3, id: 'p-4' }, playing: true }))).toMatchObject([{ text: 'Play', name: 'Play page 3' }]);
  });
  it('marks the page that is on the stage', () => {
    expect(button()).not.toContain('aria-current');
    expect(button({ clip: PAGE_3 })).toContain('aria-current="true"');
  });
  it('is not there when its clip cannot be played', () => {
    expect(button({ trouble: 'browser' })).toBe('');
    expect(button({ trouble: 'jump' })).toBe('');
  });
  it('stays when the video did not come, because the next try can work', () => expect(names(button({ trouble: 'line' }))).toEqual(['Play page 3']));
  it('never has the same name as a button of the stage', () => {
    for (const over of [{}, { clip: PAGE_3 }, { clip: PAGE_3, playing: true, waiting: true }, { clip: PAGE_3, playing: true }]) {
      const all = [...names(stage(over)), ...names(button(over))];
      expect(new Set(all).size).toBe(all.length);
    }
  });
});

it('MOCKED: a row without a clip that can be played is only words', () => {
  const row = (over: Partial<ClipPlayer>, clip: typeof PAGE_3 | null = PAGE_3) =>
    renderToStaticMarkup(<ClipRow player={player(over)} clip={clip} number={3}>It was dark.</ClipRow>);
  for (const html of [row({}, null), row({ trouble: 'browser' }), row({ trouble: 'jump' })]) {
    expect(html).toContain('It was dark.');
    expect(html).not.toContain('<button');
  }
  expect(row({})).toContain('<button');
});

it('MOCKED: StageLayout puts the stage before the words, for the eye and for the keyboard', () => {
  const html = renderToStaticMarkup(<StageLayout stage={<i>stage</i>}><p>words</p></StageLayout>);
  expect(html.indexOf('stage</i>')).toBeGreaterThan(-1);
  expect(html.indexOf('words')).toBeGreaterThan(html.indexOf('stage</i>'));
});

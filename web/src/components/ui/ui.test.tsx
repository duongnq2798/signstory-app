import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, ButtonLink, buttonClass } from './Button';
import { TextBox, TextField, Tick } from './Field';
import { Icon, ICONS } from './Icon';
import { Notice } from './Notice';
import { DESK_COLOUR, Screen, type Desk } from './Screen';
import { useLateConfirm } from './useLateConfirm';

const css = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');
const hex = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? '';
/** What a screen reader gets: the words that are not hidden from it. */
const said = (html: string) => html.replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>.*?<\/\1>/g, '').replace(/<[^>]+>/g, '');

describe('Button', () => {
  it('is a plain button that never submits a form by accident', () => {
    const html = renderToStaticMarkup(<Button>Play</Button>);
    expect(html).toContain('type="button"');
    expect(html).toContain('border-line-strong');
  });
  it('gives every kind a target of 44 px or more', () => {
    for (const kind of ['main', 'ink', 'plain', 'quiet'] as const) expect(buttonClass(kind)).toMatch(/\bmin-h-1[12]\b/);
  });
  it('renders a link with the same look', () => {
    expect(renderToStaticMarkup(<ButtonLink kind="main" href="/sign">Sign a story</ButtonLink>)).toMatch(/<a [^>]*bg-accent[^>]*href="\/sign"/);
  });
  it('answers a press with a darker ground, whatever the kind', () => {
    for (const kind of ['main', 'ink', 'plain', 'quiet'] as const) expect(buttonClass(kind)).toMatch(/not-disabled:active:bg-/);
  });
  it('has an edge of its own in every kind, because high contrast mode takes the ground away', () => {
    for (const kind of ['main', 'ink', 'plain', 'quiet'] as const) expect(buttonClass(kind)).toContain('border-[1.5px]');
  });
  it('holds a second label from the start, and says only the one that is on', () => {
    const copy = (on: boolean) => renderToStaticMarkup(<Button alt={{ label: 'Link copied', on }}>Copy link</Button>);
    for (const on of [false, true]) expect(copy(on)).toMatch(/Copy link.*Link copied/);
    expect(said(copy(false))).toBe('Copy link');
    expect(said(copy(true))).toBe('Link copied');
    expect(said(renderToStaticMarkup(<ButtonLink href="/" alt={{ label: 'Open', on: true }}>Go</ButtonLink>))).toBe('Open');
  });
  it('holds every label it can ever have, so the press that writes in ink does not change its width', () => {
    const write = (now: string) => renderToStaticMarkup(
      <Button alt={['Update my page', 'Back to pencil'].map((label) => ({ label, on: label === now }))}>Write it in my book</Button>);
    for (const now of ['Write it in my book', 'Update my page', 'Back to pencil']) {
      expect(write(now)).toMatch(/Write it in my book.*Update my page.*Back to pencil/);
      expect(said(write(now))).toBe(now);
    }
  });
  it('changes the colour of its words together with the ground, or black words stand on black for a moment', () => {
    expect(css).toMatch(/\.btn \{\s*transition: scale 160ms, background-color 150ms, color 150ms;/);
  });
});

it('useLateConfirm lets nothing through in the moment a question appears', () => {
  const Ask = ({ open }: { open: boolean }) => (useLateConfirm(open) ? 'yes' : 'not yet');
  expect(renderToStaticMarkup(<Ask open />)).toBe('not yet');
  expect(renderToStaticMarkup(<Ask open={false} />)).toBe('not yet');
});

describe('Icon', () => {
  it('has a shape for every name, hidden from screen readers', () => {
    expect(ICONS).toEqual(expect.arrayContaining(['play', 'pause', 'again', 'slow', 'repeat', 'check', 'warn', 'pencil', 'nib']));
    for (const name of ICONS) {
      const html = renderToStaticMarkup(<Icon name={name} />);
      expect(html, name).toMatch(/^<svg aria-hidden="true"/);
      expect(/ d="([^"]*)"/.exec(html)?.[1].length ?? 0, name).toBeGreaterThan(5);
    }
  });
});

describe('fields', () => {
  it('ties the hint and the error to the field', () => {
    const html = renderToStaticMarkup(<TextBox id="p3" label="Your sentence" hint="Watch your signing first." error="Write a few words first." />);
    expect(html).toContain('for="p3"');
    expect(html).toContain('aria-describedby="p3-hint p3-error"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
  });
  it('adds no empty wiring', () => {
    const html = renderToStaticMarkup(<TextField id="n" label="Name" />);
    expect(html).not.toContain('aria-describedby=');
    expect(html).not.toContain('aria-invalid=');
  });
  it('makes the whole line of a tick a target', () => {
    expect(renderToStaticMarkup(<Tick>I agree</Tick>)).toMatch(/^<label class="flex min-h-11[^"]*"><input type="checkbox"/);
  });
});

describe('Notice', () => {
  it('passes on what it is given', () => {
    expect(renderToStaticMarkup(<Notice tone="problem" role="alert">No</Notice>)).toMatch(/border-problem[^>]* role="alert"/);
  });
  it('stands on white, so it can be read on every desk, with an icon that only decorates', () => {
    for (const tone of ['plain', 'good', 'warn', 'problem'] as const) {
      const html = renderToStaticMarkup(<Notice tone={tone}>Your story is saved.</Notice>);
      expect(html).toContain('bg-surface');
      expect(said(html)).toBe('Your story is saved.');
    }
    expect(renderToStaticMarkup(<Notice tone="warn">Wait</Notice>)).toContain('<svg aria-hidden="true"');
  });
});

describe('Screen', () => {
  it('is paper without a desk, and passes on what it is given', () => {
    const html = renderToStaticMarkup(<Screen width="stage" aria-busy>x</Screen>);
    expect(html).toMatch(/^<main /);
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toMatch(/data-desk|theme-color/);
  });
  it('names its desk, and gives the colour to the bar of the browser too', () => {
    for (const desk of ['student', 'teacher', 'family'] as const) {
      const html = renderToStaticMarkup(<Screen desk={desk}>x</Screen>);
      expect(html).toContain(`data-desk="${desk}"`);
      expect(html).toContain(`<meta name="theme-color" content="${DESK_COLOUR[desk]}"/>`);
    }
  });
});

describe('colours in globals.css', () => {
  const channel = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const light = (h: string) => [1, 3, 5].map((i) => channel(parseInt(h.slice(i, i + 2), 16))).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [light(hex(a)), light(hex(b))].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const DESK: Record<Desk, string> = { student: 'sky', teacher: 'lime', family: 'peach' };

  for (const ground of ['paper', 'surface', 'wash', 'sky', 'lime', 'peach', 'mark']) {
    for (const text of ['ink', 'soft', 'pencil', 'pencil-desk', 'good', 'warn', 'problem']) {
      it(`${text} can be read on ${ground}`, () => expect(contrast(text, ground)).toBeGreaterThanOrEqual(4.5));
    }
    for (const edge of ['line-strong', 'focus']) {
      it(`${edge} can be seen on ${ground}`, () => expect(contrast(edge, ground)).toBeGreaterThanOrEqual(3));
    }
  }
  it.each(['paper', 'surface'])('the cloth can be read as text on %s', (ground) => {
    expect(contrast('cloth', ground)).toBeGreaterThanOrEqual(4.5);
  });
  it('white words can be read on the cloth, and black ones on the empty picture', () => {
    expect(contrast('surface', 'cloth')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('ink', 'stone')).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['paper', 'sky', 'lime', 'peach'])('second-level text is easy to read on %s', (ground) => {
    expect(contrast('soft', ground)).toBeGreaterThanOrEqual(7);
  });
  it('the dashes of a loose draft can be seen on a sheet', () => {
    expect(contrast('pencil-loose', 'surface')).toBeGreaterThanOrEqual(4.5);
  });
  it('the filled button can be read, also under the pointer and while it is pressed', () => {
    expect(css).toContain('--accent: var(--cloth);');
    expect(css).toContain('--accent-strong: var(--cloth-deep);');
    expect(contrast('on-accent', 'cloth')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('on-accent', 'cloth-deep')).toBeGreaterThanOrEqual(4.5);
  });
  it('the filled button of the teacher has black words and a black edge', () => {
    const teacher = /\[data-desk='teacher'\] \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(teacher).toContain('--accent: var(--lime-deep);');
    expect(teacher).toContain('--accent-strong: var(--lime-press);');
    expect(teacher).toContain('--on-accent: var(--ink);');
    expect(teacher).toContain('--accent-edge: var(--ink);');
    expect(contrast('ink', 'lime-deep')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('ink', 'lime-press')).toBeGreaterThanOrEqual(4.5);
  });
  it('a press can be seen: the ground of every kind of button gets darker by a step that shows in daylight', () => {
    for (const [rest, pressed] of [['cloth', 'cloth-deep'], ['surface', 'stone'], ['lime-deep', 'lime-press']]) expect(contrast(rest, pressed)).toBeGreaterThanOrEqual(1.4);
  });
  it('the grain never takes the English away: none in high contrast mode, none for a person who asks for more contrast', () => {
    for (const query of ['forced-colors: active', 'prefers-contrast: more']) expect(css).toMatch(new RegExp(`@media [^{]*\\(${query}\\)[^{]*\\{\\s*:root \\{[^}]*--tooth: none;`));
  });
  it.each(['student', 'teacher', 'family'] as const)('the desk of the %s has one colour in the page and in the bar of the browser', (desk) => {
    expect(DESK_COLOUR[desk]).toBe(hex(DESK[desk]));
    expect(css).toMatch(new RegExp(`\\[data-desk='${desk}'\\][^{]*\\{[^}]*var\\(--${DESK[desk]}\\)`));
  });
});

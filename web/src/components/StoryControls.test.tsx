import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CONTROL_LABEL, SAMPLE_CONTROL_LABEL, type Control } from '@/lib/session/controls';
import { StoryControls } from './StoryControls';

const press = Object.fromEntries(Object.keys(CONTROL_LABEL).map((c) => [c, () => {}])) as Record<Control, () => void>;
const buttons = (controls: Control[]) =>
  [...renderToStaticMarkup(<StoryControls controls={controls} press={press} />).matchAll(/<button([^>]*)>(.*?)<\/button>/g)]
    .map(([, attrs, label]) => ({ label, filled: attrs.includes('data-kind="main"'), big: /\bmin-h-1[1-9]\b/.test(attrs) }));

describe('StoryControls', () => {
  it('shows the controls in the order it is given, easy to hit', () => {
    expect(buttons(['recordOnly', 'cancel'])).toEqual([
      { label: 'Sign now, translate after I stop', filled: true, big: true },
      { label: 'Cancel', filled: false, big: true },
    ]);
  });
  it('on the sample page, does not ask the reader to sign', () => {
    const all = Object.keys(CONTROL_LABEL) as Control[];
    const html = renderToStaticMarkup(<StoryControls controls={all} press={press} labels={SAMPLE_CONTROL_LABEL} />);
    expect(html).toContain('>Play the sample now, translate it after<');
    expect(html).not.toMatch(/Sign now|\bI stop/);
    for (const c of all) if (c !== 'recordOnly') expect(html).toContain(`>${CONTROL_LABEL[c]}<`);
  });
  it('fills one button only, and never Cancel', () => {
    expect(buttons(['cancel']).map((b) => b.filled)).toEqual([false]);
    expect(buttons(['retryLive', 'recordOnly']).map((b) => b.filled)).toEqual([true, false]);
  });
  it('fills none when something else on the screen is the next step', () => {
    const html = renderToStaticMarkup(<StoryControls controls={['recordForYourself']} press={press} leads={false} />);
    expect(html).not.toContain('data-kind="main"');
  });
  it('shows no button when there is nothing to press', () => {
    expect(buttons([])).toEqual([]);
  });
});

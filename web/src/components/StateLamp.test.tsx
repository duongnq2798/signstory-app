import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StateLamp } from './StateLamp';

const strip = (label: string, live: boolean) => renderToStaticMarkup(<StateLamp icon="●" label={label} hint="More words." live={live} />);
const heights = (html: string) => html.match(/\b(sm:)?h-\d+/g);

describe('StateLamp', () => {
  it('is the live region, and has one height in every state, so the picture under it never moves', () => {
    expect(strip('Wait', false)).toMatch(/^<p role="status"/);
    expect(heights(strip('Sign now', true))).toEqual(heights(strip('Wait', false)));
    expect(heights(strip('Live translation did not start', false))).toEqual(heights(strip('Wait', false)));
  });
  it('has a white light only while the person is being recorded', () => {
    expect(strip('Sign now', true)).toContain('rounded-full');
    expect(strip('Wait', false)).not.toContain('rounded-full');
  });
});

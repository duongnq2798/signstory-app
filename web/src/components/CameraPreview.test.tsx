import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CameraPreview } from './CameraPreview';

const OUTLINE_HELP = 'Keep your face and hands inside the outline.';
const camera = {} as MediaStream;

describe('CameraPreview', () => {
  it('shows the own camera like a mirror, and the outline only while there is no picture', () => {
    const before = renderToStaticMarkup(<CameraPreview stream={null} />);
    expect(before).toMatch(/<video[^>]*aria-label="Your camera"[^>]*class="[^"]*-scale-x-100/);
    expect(before).toContain('<svg');
    expect(before).toContain(OUTLINE_HELP);
    expect(renderToStaticMarkup(<CameraPreview stream={camera} />)).toMatch(/<video[^>]*><\/video><\/div>$/); // nothing on the picture
  });
  it('shows the sample signer as it is: a mirrored sign is another sign', () => {
    const html = renderToStaticMarkup(<CameraPreview stream={null} sample />);
    expect(html).toContain('aria-label="The sample signer"');
    expect(html).not.toMatch(/scale-x|<svg/);
    expect(html).not.toContain(OUTLINE_HELP);
  });
});

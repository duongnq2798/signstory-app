import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CameraError } from '@/lib/capture/camera';
import { CameraHelp } from './CameraHelp';

const ERRORS: CameraError[] = ['permission_denied', 'no_camera', 'in_use', 'insecure_context', 'stopped', 'unknown'];
const render = (error: CameraError) => renderToStaticMarkup(<CameraHelp error={error} onRetry={() => {}} />);

describe('CameraHelp', () => {
  it('keeps one message per problem', () => {
    const messages = ERRORS.map((e) => render(e).match(/<p role="alert"[^>]*>.*?<span>(.*?)<\/span><\/p>/)?.[1]);
    expect(new Set(messages).size).toBe(ERRORS.length);
    for (const m of messages) expect(m).toMatch(/camera/i);
  });
  it('always offers another try and a way that needs no camera, both easy to hit', () => {
    for (const e of ERRORS) {
      expect(render(e)).toMatch(/<button [^>]*class="[^"]*\bmin-h-12\b[^"]*">Try the camera again<\/button>/);
      expect(render(e)).toMatch(/<a [^>]*class="[^"]*\bmin-h-11\b[^"]*" href="\/upload">Upload a signed video instead<\/a>/);
    }
  });
  it('says that the sample did not load, and offers the books and another try, without a word about a camera', () => {
    const html = render('clip_unavailable');
    expect(html).toMatch(/<p role="alert".*?<span>The sample video could not be loaded\.<\/span>/);
    expect(html).toMatch(/<a [^>]*class="[^"]*\bmin-h-11\b[^"]*" href="\/">Open your books<\/a>/);
    expect(html).toMatch(/<button [^>]*class="[^"]*\bmin-h-12\b[^"]*">Try again<\/button>/);
    expect(html).not.toMatch(/camera|upload/i);
  });
  it('says why there is no book when nobody has watched the sample to its end, and offers the same two ways on', () => {
    const html = render('clip_unfinished');
    expect(html).toMatch(/<p role="alert".*?<span>The sample did not play to its end, so no book was made\. Stay on this page while it plays\.<\/span>/);
    expect(html).toContain('>Try again</button>');
    expect(html).toContain('href="/">Open your books</a>');
    expect(html).not.toMatch(/camera|upload/i);
  });
});

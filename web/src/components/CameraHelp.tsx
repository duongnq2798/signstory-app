import type { CameraError } from '@/lib/capture/camera';
import { Button, ButtonLink } from './ui/Button';
import { Icon } from './ui/Icon';

const HELP: Record<CameraError, string> = {
  permission_denied: 'Your camera is blocked. Allow the camera for this site in your browser, then reload this page.',
  no_camera: 'No camera was found. Connect a camera and reload this page.',
  in_use: 'Another app is using your camera. Close it, then reload this page.',
  insecure_context: 'The camera only works on a secure (https) page.',
  stopped: 'Your camera stopped. Check that it is connected and allowed, then try again.',
  unknown: 'We could not open your camera. Reload the page and try again.',
  clip_unavailable: 'The sample video could not be loaded.',
  clip_unfinished: 'The sample did not play to its end, so no book was made. Stay on this page while it plays.',
};
const CAMERA_WAYS = { retry: 'Try the camera again', href: '/upload', link: 'Upload a signed video instead' };
const SAMPLE_WAYS = { retry: 'Try again', href: '/', link: 'Open your books' };

export function CameraHelp({ error, onRetry }: { error: CameraError; onRetry: () => void }) {
  const ways = error === 'clip_unavailable' || error === 'clip_unfinished' ? SAMPLE_WAYS : CAMERA_WAYS;
  return (
    <div className="space-y-5">
      <p role="alert" className="flex gap-3 text-lg"><Icon name="warn" className="mt-0.5 size-6 text-warn" /><span>{HELP[error]}</span></p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button kind="main" onClick={onRetry}>{ways.retry}</Button>
        <ButtonLink kind="quiet" href={ways.href}>{ways.link}</ButtonLink>
      </div>
    </div>
  );
}

'use client';
import { useCallback, useEffect, useState } from 'react';
import { CAMERA_QUESTION_AFTER_MS } from '@/lib/config';
import { classifyCameraError, isAsking, openCamera, type CameraError, type CameraStatus, type ClipError } from './camera';
import { openClipStream, type ClipStream } from './clipStream';

/** Where the picture comes from: the camera of the person, or a clip that stands in for it. */
export type SignSource = { kind: 'camera' } | { kind: 'clip'; url: string };
type Opened = { stream: MediaStream; clip: ClipStream | null; close: () => void };

async function open(clipUrl: string | null): Promise<Opened> {
  if (clipUrl !== null) {
    const clip = await openClipStream(clipUrl);
    return { stream: clip.stream, clip, close: clip.close };
  }
  const stream = await openCamera();
  return { stream, clip: null, close: () => stream.getTracks().forEach((t) => t.stop()) };
}

/** The camera is open for as long as the page is. `retryCamera` asks for it again without a reload. */
export function useCamera(source: SignSource) {
  const clipUrl = source.kind === 'clip' ? source.url : null;
  const [opened, setOpened] = useState<Opened | null>(null);
  const [camera, setCamera] = useState<CameraStatus>('opening');
  const [cameraError, setCameraError] = useState<CameraError | null>(null);
  const [tries, setTries] = useState(1);

  useEffect(() => {
    let cancelled = false;
    let mine: Opened | null = null;
    const question = setTimeout(async () => {
      if (clipUrl === null && await isAsking() && !cancelled && !mine) setCamera((now) => (now === 'opening' ? 'asking' : now));
    }, CAMERA_QUESTION_AFTER_MS);
    // Unplugged, or no longer allowed. Our own `stop()` does not fire this event.
    const onStopped = () => { setCameraError('stopped'); setCamera('error'); };
    open(clipUrl).then(
      (o) => {
        if (cancelled) { o.close(); return; }
        mine = o;
        if (!o.clip) o.stream.getVideoTracks()[0]?.addEventListener('ended', onStopped);
        setOpened(o);
        setCameraError(null);
        setCamera('ready');
      },
      (e) => {
        if (cancelled) return;
        setCameraError(clipUrl === null ? classifyCameraError(e) : 'clip_unavailable');
        setCamera('error');
      },
    );
    return () => {
      cancelled = true;
      clearTimeout(question);
      mine?.stream.getVideoTracks()[0]?.removeEventListener('ended', onStopped);
      mine?.close();
    };
  }, [tries, clipUrl]);

  // The error stays until the camera opens, so the help and its focused button do not blink away during the try.
  const retryCamera = useCallback(() => { setCamera('opening'); setTries((n) => n + 1); }, []);

  /** The clip was loaded, but it is of no use any more. `retryCamera` loads it again. */
  const failClip = useCallback((why: ClipError) => {
    opened?.close();
    setOpened(null);
    setCameraError(why);
    setCamera('error');
  }, [opened]);

  return { stream: opened?.stream ?? null, clip: opened?.clip ?? null, camera, cameraError, retryCamera, failClip };
}

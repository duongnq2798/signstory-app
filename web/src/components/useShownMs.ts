import { useCallback, useEffect, useRef } from 'react';
import type { ClipPlayer } from './useClipPlayer';

/** The time of the picture that is on the screen. `currentTime` runs ahead of it, and is all that an older browser knows. */
export function useShownMs({ videoRef, ready, currentMs }: ClipPlayer): () => number {
  const shown = useRef<number | null>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !('requestVideoFrameCallback' in video)) return;
    let request = video.requestVideoFrameCallback(function look(_, { mediaTime }) {
      shown.current = mediaTime * 1000;
      request = video.requestVideoFrameCallback(look);
    });
    return () => video.cancelVideoFrameCallback(request);
  }, [videoRef]);
  return useCallback(() => (ready && shown.current !== null ? shown.current : currentMs()), [ready, currentMs]);
}

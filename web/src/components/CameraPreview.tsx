'use client';
import { useEffect, useRef } from 'react';

const OUTLINE_HELP = 'Keep your face and hands inside the outline.';

/** Before the camera is on: where to sit. As wide as the elbows, because hands need that room. */
function Outline() {
  return (
    <div className="absolute inset-0 grid grid-rows-[auto_minmax(0,1fr)] bg-wash">
      <p className="px-4 pt-4 text-center text-[1.0625rem]/snug font-semibold text-balance">{OUTLINE_HELP}</p>
      <svg aria-hidden viewBox="0 0 400 240" preserveAspectRatio="xMidYMax meet" fill="none" stroke="currentColor" strokeWidth={3} className="size-full text-stone-deep">
        <path d="M62 240c4-42 14-76 34-92 18-14 44-20 68-26 8-2 10-8 8-16-10-10-15-24-15-39 0-28 18-49 43-49s43 21 43 49c0 15-5 29-15 39-2 8 0 14 8 16 24 6 50 12 68 26 20 16 30 50 34 92" />
      </svg>
    </div>
  );
}

/**
 * The picture, and nothing on it: people read hands and faces there. The own camera is mirrored; the sample signer is not, because a
 * mirrored sign is another sign. `still` keeps the last picture after Stop.
 */
export function CameraPreview({ stream, still = false, sample = false }: { stream: MediaStream | null; still?: boolean; sample?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  useEffect(() => {
    if (!stream) return;
    if (still) ref.current?.pause();
    else ref.current?.play().catch(() => { /* `autoPlay` starts it as soon as there is a picture */ });
  }, [stream, still]);
  return (
    <div className="relative aspect-4/3 overflow-hidden rounded-[2px] bg-wash">
      <video ref={ref} autoPlay muted playsInline aria-label={sample ? 'The sample signer' : 'Your camera'}
        className={`size-full object-cover ${sample ? '' : '-scale-x-100'}`} />
      {!stream && !sample && <Outline />}
    </div>
  );
}

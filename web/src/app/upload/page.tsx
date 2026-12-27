'use client';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { TopBar } from '@/components/look/TopBar';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useUploadBook } from '@/lib/batch/useUploadBook';
import { useConsent } from '@/lib/consent';
import { ChosenVideo } from './ChosenVideo';

export default function UploadPage() {
  const { phase, progress, error, needsTerms, savedId, start, cancel } = useUploadBook();
  const agreed = useConsent('video');
  const [video, setVideo] = useState<{ file: File; url: string } | null>(null);
  const [tried, setTried] = useState<string | null>(null); // what went wrong was about this video
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const busy = phase !== 'idle' && phase !== 'error';

  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url); }, [video]);

  const take = (file: File | undefined) => { if (file && !busy) setVideo({ file, url: URL.createObjectURL(file) }); };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); };
  const choose = () => input.current?.click();

  return (
    <Screen width="stage" desk="student">
      <TopBar />
      <header className="pt-3.5 pb-3"><h1>Upload a signed video</h1></header>
      <input ref={input} type="file" tabIndex={-1} aria-label="Signed video" className="sr-only"
        accept="video/mp4,video/x-m4v,video/quicktime,video/webm" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="mt-0" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
        {video ? (
          <ChosenVideo key={video.url} video={video} phase={phase} progress={progress} bookId={savedId}
            error={tried !== video.url || (needsTerms && agreed) ? null : error}
            onStart={() => { setTried(video.url); void start(video.file); }} onStop={cancel} onChoose={choose} />
        ) : (
          <div className={`flex min-h-[min(60svh,30rem)] flex-col items-center justify-center gap-4 border-[2.5px] border-dashed border-ink p-6 text-center ${over ? 'bg-surface' : ''}`}>
            <p className="text-[clamp(1.5rem,1.2rem+1.4vw,2.25rem)]/tight font-semibold max-sm:hidden">Drop your video here</p>
            <Button kind="main" onClick={choose}>Choose a video</Button>
            <p className="text-balance">MP4, MOV or WebM, up to 100 MB and 5 minutes</p>
          </div>
        )}
      </div>
    </Screen>
  );
}

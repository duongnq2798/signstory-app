'use client';
import { useEffect, useRef, useState } from 'react';
import { openCamera } from '@/lib/capture/camera';
import { startRecording } from '@/lib/capture/recorder';
import { ensureSeekable } from '@/lib/capture/seekable';

const RECORD_MS = 4000;
const TARGET_S = 2;
const TOLERANCE_S = 0.3;

type Result = { requested: string; mime: string; variant: 'raw' | 'fixed'; durationFinite: boolean; durationS: number | null; seekOk: boolean; currentTimeS: number | null };

/** Loads a blob into a detached video, then measures its duration and one seek to TARGET_S. Bounded by timeouts. */
async function measure(blob: Blob): Promise<Pick<Result, 'durationFinite' | 'durationS' | 'seekOk' | 'currentTimeS'>> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement('video');
  v.muted = true;
  v.preload = 'metadata';
  const wait = (event: string, ms: number) => new Promise<boolean>((resolve) => {
    const t = setTimeout(() => { v.removeEventListener(event, on); resolve(false); }, ms);
    const on = () => { clearTimeout(t); v.removeEventListener(event, on); resolve(true); };
    v.addEventListener(event, on);
  });
  try {
    const loaded = wait('loadedmetadata', 5000);
    v.src = url;
    await loaded;
    const durationFinite = Number.isFinite(v.duration);
    const seeked = wait('seeked', 5000);
    v.currentTime = TARGET_S;
    const didSeek = await seeked;
    const t = v.currentTime;
    return {
      durationFinite,
      durationS: durationFinite ? Math.round(v.duration * 100) / 100 : null,
      seekOk: didSeek && Math.abs(t - TARGET_S) <= TOLERANCE_S,
      currentTimeS: Math.round(t * 100) / 100,
    };
  } finally {
    v.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

export default function SeekProbe() {
  const stream = useRef<MediaStream | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => { stream.current?.getTracks().forEach((t) => t.stop()); }, []);

  async function run(requested: 'video/mp4' | 'video/webm') {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      stream.current ??= await openCamera();
      const handle = startRecording(stream.current, { mime: requested });
      await new Promise((r) => setTimeout(r, RECORD_MS));
      const rec = await handle.stop();
      const raw = await measure(rec.blob);
      const fixedBlob = await ensureSeekable(rec.blob, rec.mime, rec.durationMs);
      const fixed = await measure(fixedBlob);
      setResults((prev) => [
        ...prev,
        { requested, mime: rec.mime, variant: 'raw', ...raw },
        { requested, mime: rec.mime, variant: 'fixed', ...fixed },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.name : 'unknown');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Seek probe (dev only)</h1>
      <p>Records {RECORD_MS / 1000} s from the camera, then checks that the video can seek to {TARGET_S} s. No API calls.</p>
      <div className="flex gap-3">
        <button type="button" className="min-h-11 rounded border px-4" disabled={busy} onClick={() => void run('video/mp4')}>Probe MP4</button>
        <button type="button" className="min-h-11 rounded border px-4" disabled={busy} onClick={() => void run('video/webm')}>Probe WebM</button>
      </div>
      <p role="status">{busy ? 'Recording…' : 'Idle'}</p>
      {error && <p role="alert">Probe failed: {error}</p>}
      <output data-testid="seek-results" className="block whitespace-pre font-mono text-sm">{JSON.stringify(results, null, 2)}</output>
    </main>
  );
}

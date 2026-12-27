'use client';
import { useEffect, useRef, useState } from 'react';
import { openCamera } from '@/lib/capture/camera';
import { startRecording, type RecordingHandle } from '@/lib/capture/recorder';
import { requestLiveSession } from '@/lib/session/requestLiveSession';
import { connectRealtime, type RealtimeHandle } from '@/lib/signspeak/realtimeClient';
import { applyTranscript, EMPTY_TRANSCRIPT, type TranscriptState } from '@/lib/session/transcript';
import { FINAL_WAIT_MS } from '@/lib/config';

type LogRow = { t: number; dir: 'in' | 'out' | 'note'; data: unknown };
type Result = { url: string; mime: string; durationMs: number; offsetMs: number; callUrl: string | null };
type Live = { stream?: MediaStream; recorder?: RecordingHandle; rt?: RealtimeHandle; slrStartAt?: number; pendingStart?: boolean; onDone?: () => void; stopping?: boolean };

export default function RealtimeDiagnostics() {
  const previewRef = useRef<HTMLVideoElement>(null);
  const playbackRef = useRef<HTMLVideoElement>(null);
  const live = useRef<Live>({});
  const transcriptRef = useRef<TranscriptState>(EMPTY_TRANSCRIPT);
  const stopAtMs = useRef<number | null>(null);
  const [transcript, setTranscript] = useState<TranscriptState>(EMPTY_TRANSCRIPT);
  const [rows, setRows] = useState<LogRow[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [running, setRunning] = useState(false);
  const [correctionMs, setCorrectionMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const resultUrlRef = useRef<string | null>(null);

  useEffect(() => () => {
    const l = live.current;
    if (l.recorder || l.stream) {
      l.stopping = true;
      void l.rt?.hangup();
      l.stream?.getTracks().forEach((t) => t.stop());
    }
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
  }, []);

  const elapsed = () => Math.round(performance.now() - (live.current.recorder?.t0 ?? performance.now()));
  const log = (dir: LogRow['dir'], data: unknown) => setRows((r) => [...r, { t: elapsed(), dir, data }]);

  function sendStart() {
    const l = live.current;
    if (l.stopping) return;
    if (!l.rt) { l.pendingStart = true; return; }
    if (l.slrStartAt !== undefined) return;
    const id = l.rt.send({ type: 'slr.start' });
    l.slrStartAt = performance.now();
    log('out', { type: 'slr.start', event_id: id });
  }

  async function start() {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    if (resultUrlRef.current) { URL.revokeObjectURL(resultUrlRef.current); resultUrlRef.current = null; }
    setError(null); setRows([]); setResult(null);
    transcriptRef.current = EMPTY_TRANSCRIPT; setTranscript(EMPTY_TRANSCRIPT);
    const run: Live = {};
    live.current = run;
    try {
      const stream = await openCamera();
      run.stream = stream;
      if (run.stopping) { stream.getTracks().forEach((t) => t.stop()); return; }
      if (previewRef.current) previewRef.current.srcObject = stream;
      run.recorder = startRecording(stream);
      setRunning(true);
      log('note', { recorderMime: run.recorder.mime ?? '(browser default)' });
      const minted = await requestLiveSession();
      if (run.stopping) return;
      log('note', 'minted client secret');
      const rt = await connectRealtime({
        stream, clientSecret: minted.clientSecret, iceServers: minted.iceServers,
        onRaw: (raw) => log('in', raw),
        onEvent: (e) => {
          if (e.type === 'admitted') sendStart();
          if (e.type === 'transcript') {
            transcriptRef.current = applyTranscript(transcriptRef.current, e, performance.now() - run.slrStartAt!);
            setTranscript(transcriptRef.current);
            if (transcriptRef.current.done) run.onDone?.();
          }
        },
      });
      if (run.stopping) { await rt.hangup(); return; }
      run.rt = rt;
      log('note', { callUrl: rt.callUrl });
      if (run.pendingStart) sendStart();
    } catch (e) {
      setError(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
      if (!run.stopping) {
        run.stopping = true;
        void run.rt?.hangup();
        void run.recorder?.stop().catch(() => undefined);
        run.stream?.getTracks().forEach((t) => t.stop());
        setRunning(false);
      }
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  async function stop() {
    const l = live.current;
    if (!l.recorder || l.stopping) return;
    l.stopping = true;
    if (l.rt && l.slrStartAt !== undefined && !transcriptRef.current.done) {
      log('out', { type: 'slr.stop', event_id: l.rt.send({ type: 'slr.stop' }) });
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, FINAL_WAIT_MS);
        l.onDone = () => { clearTimeout(timer); resolve(); };
      });
    }
    const rec = await l.recorder.stop();
    await l.rt?.hangup();
    l.stream?.getTracks().forEach((t) => t.stop());
    setRunning(false);
    setResult({
      url: (resultUrlRef.current = URL.createObjectURL(rec.blob)), mime: rec.mime, durationMs: Math.round(rec.durationMs),
      offsetMs: l.slrStartAt !== undefined ? Math.round(l.slrStartAt - l.recorder.t0) : 0, callUrl: l.rt?.callUrl ?? null,
    });
  }

  function play(startMs: number, endMs: number) {
    const v = playbackRef.current;
    if (!v || !result) return;
    stopAtMs.current = endMs + result.offsetMs + correctionMs;
    v.currentTime = Math.max(0, (startMs + result.offsetMs + correctionMs) / 1000);
    void v.play();
  }

  function download() {
    const blob = new Blob([JSON.stringify({ rows, transcript: transcriptRef.current, result: result && { ...result, url: undefined }, correctionMs }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `realtime-spike-${Date.now()}.json`;
    a.click();
  }

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-6 font-mono text-sm">
      <h1 className="text-xl font-bold">Realtime diagnostics (dev only)</h1>
      <div className="flex gap-2">
        <button type="button" className="rounded border px-3 py-1" onClick={start} disabled={running || busy}>Start</button>
        <button type="button" className="rounded border px-3 py-1" onClick={stop} disabled={!running}>Stop</button>
        <button type="button" className="rounded border px-3 py-1" onClick={download} disabled={rows.length === 0}>Download log</button>
      </div>
      {error && <p role="alert" className="text-red-700">Error: {error}</p>}
      <video ref={previewRef} autoPlay muted playsInline className="w-80 -scale-x-100 bg-black" aria-label="Camera preview" />
      <section>
        <h2 className="font-bold">Transcript (ignoredEvents: {transcript.ignoredEvents}, done: {String(transcript.done)})</h2>
        <ol>
          {transcript.segments.map((s) => (
            <li key={s.id}>
              <button type="button" className="underline" onClick={() => play(s.startMs, s.endMs)} disabled={!result}>play</button>{' '}
              [{s.status}] {s.startMs}–{s.endMs} ms: {s.text}
            </li>
          ))}
        </ol>
      </section>
      {result && (
        <section className="space-y-2">
          <p>mime: {result.mime} · duration: {result.durationMs} ms · offset (slr.start − t0): {result.offsetMs} ms · callUrl: {String(result.callUrl)}</p>
          <label className="block">Correction ms:{' '}
            <input type="number" step={50} value={correctionMs} onChange={(e) => setCorrectionMs(Number(e.target.value))} className="w-24 border px-1" />
          </label>
          <video ref={playbackRef} src={result.url} controls className="w-96"
            onTimeUpdate={(e) => { const v = e.currentTarget; if (stopAtMs.current !== null && v.currentTime * 1000 >= stopAtMs.current) { v.pause(); stopAtMs.current = null; } }} />
        </section>
      )}
      <table className="w-full">
        <tbody>
          {rows.slice(-200).map((r, i) => (
            <tr key={i} className="border-t align-top">
              <td className="pr-2">{r.t}</td><td className="pr-2">{r.dir}</td>
              <td className="pr-2" data-testid="log-type">{typeof r.data === 'object' && r.data !== null && typeof (r.data as { type?: unknown }).type === 'string' ? (r.data as { type: string }).type : ''}</td>
              <td className="break-all">{JSON.stringify(r.data).slice(0, 400)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

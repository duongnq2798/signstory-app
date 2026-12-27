'use client';
import { useCallback, useEffect, useEffectEvent, useReducer, useRef, useState } from 'react';
import { INITIAL_SESSION, refusalOf, sessionReducer, type SessionAction } from './machine';
import { applyTranscript, EMPTY_TRANSCRIPT, type TranscriptState } from './transcript';
import { openLiveAttempt, type AttemptEvent, type LiveAttempt } from './liveAttempt';
import { saveStory, tooShort, toStory, type Story } from './story';
import type { LostRecording } from './describeSession';
import { limitReached } from './storyClock';
import type { ClipError } from '@/lib/capture/camera';
import { startRecording, type Recording, type RecordingHandle } from '@/lib/capture/recorder';
import { useCamera, type SignSource } from '@/lib/capture/useCamera';
import { FINAL_WAIT_MS, LIVE_TAIL_MS, SAMPLE_TAIL_MS } from '@/lib/config';

export type { SignSource };
export type SignSession = ReturnType<typeof useSignSession>;

/** One recording, from Start to Stop, and the story in it. Times are performance.now(). */
type Take = {
  recorder: RecordingHandle;
  startedAt: number;
  storyStartAt: number | null;
  /** When recognition started. Stays null for a story recorded without live translation. */
  slrStartAt: number | null;
  /** Recorded without live translation, so the whole video is translated after Stop. */
  recordOnly: boolean;
  stopping: boolean;
  onDone?: () => void;
};
const TICK_MS = 250;
const DOUBLE_CLICK_GUARD_MS = 1000;
/**
 * The buttons take each other's place on screen, so the second click of a double-click would land on the next one:
 * Cancel after Start, Stop after "Sign now". Presses right after such a change are ignored. The time limits are not.
 */
const tooSoon = (movedAt: number) => performance.now() - movedAt < DOUBLE_CLICK_GUARD_MS;

/** `noAi`: Start begins the story at once, and nothing is asked of any service. */
export function useSignSession(source: SignSource = { kind: 'camera' }, { noAi = false }: { noAi?: boolean } = {}) {
  const { stream, clip, camera, cameraError, retryCamera, failClip } = useCamera(source);
  const sample = source.kind === 'clip';
  const [session, dispatch] = useReducer(sessionReducer, INITIAL_SESSION);
  const [transcript, setTranscript] = useState<TranscriptState>(EMPTY_TRANSCRIPT);
  const transcriptRef = useRef<TranscriptState>(EMPTY_TRANSCRIPT);
  const [recordingStartAt, setRecordingStartAt] = useState<number | null>(null);
  const [storyStartAt, setStoryStartAt] = useState<number | null>(null);
  const [waitedMs, setWaitedMs] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lost, setLost] = useState<LostRecording | null>(null);
  const [recordingFailed, setRecordingFailed] = useState(false);
  const [savedBookId, setSavedBookId] = useState<string | null>(null);
  const [canRetrySave, setCanRetrySave] = useState(false);
  const take = useRef<Take | null>(null);
  const attempt = useRef<LiveAttempt | null>(null);
  const story = useRef<Story | null>(null);
  const saveInFlight = useRef(false);
  const buttonsMovedAt = useRef(-Infinity);
  const disposed = useRef(false);

  const endAttempt = useCallback(async () => {
    const ending = attempt.current;
    attempt.current = null;
    try { await ending?.end(); } catch { /* closing the peer connection also ends the call */ }
  }, []);

  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      void endAttempt();
    };
  }, [endAttempt]);

  /** Throws the recording away. The camera stays open. */
  const discard = useCallback(() => {
    void endAttempt();
    take.current?.recorder.stop().catch(() => { /* nobody wants this recording */ });
    take.current = null;
    buttonsMovedAt.current = performance.now();
    setRecordingStartAt(null);
    dispatch({ type: 'reset' });
  }, [endAttempt]);

  /** Without the whole clip there is no story, so nothing is kept. After Stop nothing depends on the clip any more. */
  const giveUpClip = useCallback((why: ClipError) => {
    if (take.current?.stopping || disposed.current) return;
    discard();
    failClip(why);
  }, [discard, failClip]);

  /** From here on the person signs: the clock runs, and the buttons change. A clip starts to play. */
  const startStory = useCallback((t: Take) => {
    t.storyStartAt = performance.now();
    buttonsMovedAt.current = t.storyStartAt;
    setStoryStartAt(t.storyStartAt);
    clip?.play();
  }, [clip]);

  /**
   * Needs a running recording, an admitted session and, for a clip, somebody who can see the tab. It does not matter which of them came last.
   * A clip waits in a hidden tab anyway, and live English is shown only for the first LIVE_TEXT_MS of recognition.
   */
  const startLiveStory = useCallback(() => {
    const t = take.current;
    if (!t || t.stopping || t.storyStartAt !== null || !attempt.current?.admitted) return;
    if (clip && document.visibilityState === 'hidden') return;
    if (!attempt.current.send('slr.start')) return;
    startStory(t);
    t.slrStartAt = t.storyStartAt;
    dispatch({ type: 'admitted' });
  }, [clip, startStory]);
  useEffect(() => {
    if (!clip) return;
    document.addEventListener('visibilitychange', startLiveStory);
    return () => document.removeEventListener('visibilitychange', startLiveStory);
  }, [clip, startLiveStory]);

  /** Live translation is over. The recording goes on. "Save what I have" works at once, the ways on after a failed start do not. */
  const loseLive = useCallback((why: SessionAction) => {
    void endAttempt();
    buttonsMovedAt.current = take.current?.storyStartAt === null ? performance.now() : -Infinity;
    dispatch(why);
    take.current?.onDone?.();
  }, [endAttempt]);

  // A closed tab gives its slot back. If the page comes back after all, it says that the connection is lost.
  useEffect(() => {
    const onHide = () => { if (attempt.current) loseLive({ type: 'error', code: 'connection_failed', message: '', fatal: true }); };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [loseLive]);

  const handleEvent = useCallback((e: AttemptEvent) => {
    switch (e.type) {
      case 'minted': dispatch({ type: 'minted' }); break;
      case 'waiting': dispatch({ type: 'waiting', position: e.position }); break;
      case 'admitted': startLiveStory(); break;
      case 'activity': dispatch({ type: 'activity', state: e.state }); break;
      case 'transcript': {
        const startedAt = take.current?.slrStartAt ?? null;
        if (startedAt === null) break;
        const next = applyTranscript(transcriptRef.current, e, performance.now() - startedAt);
        transcriptRef.current = next;
        setTranscript(next);
        if (next.done) take.current?.onDone?.();
        break;
      }
      case 'ended': loseLive(e); break;
      case 'error': if (e.fatal) loseLive(e); break;
      default: break;
    }
  }, [startLiveStory, loseLive]);

  /** Only connects. The attempt is its own token: what it reports counts only while it is the current one. */
  const connect = useCallback((ms: MediaStream) => {
    const mine = openLiveAttempt({ stream: ms, onEvent: (e) => { if (attempt.current === mine) handleEvent(e); } });
    attempt.current = mine;
  }, [handleEvent]);

  // Writes the finished story to IndexedDB. Guarded so two calls never overlap.
  const save = useCallback(async () => {
    if (!story.current || saveInFlight.current || disposed.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaveError(null);
    setCanRetrySave(false);
    try {
      const book = await saveStory(story.current);
      story.current = null;
      if (!disposed.current) setSavedBookId(book.id);
    } catch {
      if (disposed.current) return;
      setSaveError('We could not save this story. Please try again.');
      setCanRetrySave(true);
      setSaving(false);
    } finally {
      saveInFlight.current = false;
    }
  }, []);

  const stop = useCallback(async () => {
    const t = take.current;
    if (!t || t.stopping) return;
    t.stopping = true;
    const stoppedAt = performance.now();
    setRecordingStartAt(null);
    setSaving(true);
    setSaveError(null);
    setRecordingFailed(false);
    dispatch({ type: 'stop' });
    // Stop recording now: what is signed after Stop must not land in the video or inflate durationMs.
    // The catch is attached at once: no unhandled rejection during the wait.
    const recorded: Promise<Recording | null> = t.recorder.stop().catch(() => null);
    let recording: Recording | null = null;
    try {
      if (t.slrStartAt !== null && attempt.current) await new Promise((resolve) => { setTimeout(resolve, LIVE_TAIL_MS); });
      if (t.slrStartAt !== null && !transcriptRef.current.done && attempt.current?.send('slr.stop')) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, FINAL_WAIT_MS);
          t.onDone = () => { clearTimeout(timer); resolve(); };
        });
      }
      recording = await recorded;
    } finally {
      await endAttempt();
      dispatch({ type: 'flushed' }); // always leave 'finalizing', even when the recorder failed
    }
    if (disposed.current) return; // the user left the page: never save an abandoned story
    if (recording && t.storyStartAt !== null && tooShort(recording, stoppedAt - t.storyStartAt)) {
      take.current = null;
      buttonsMovedAt.current = performance.now();
      setSaving(false);
      setLost('tooShort');
      dispatch({ type: 'reset' });
      return;
    }
    if (!recording || recording.blob.size === 0) { // an empty file is not a story
      setRecordingFailed(true);
      setSaveError('Recording failed, so this story could not be saved.');
      setSaving(false);
      return;
    }
    story.current = toStory({
      recording, t0: t.recorder.t0, slrStartAt: t.slrStartAt, transcript: transcriptRef.current, recordOnly: t.recordOnly, sample, noAi,
    });
    await save();
  }, [endAttempt, save, sample, noAi]);

  // The story of a clip ends by itself, as if Stop had been pressed.
  useEffect(() => {
    if (!clip) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    clip.onEnded(() => { timer = setTimeout(() => void stop(), SAMPLE_TAIL_MS); });
    clip.onBroken(() => giveUpClip('clip_unavailable'));
    return () => clearTimeout(timer);
  }, [clip, stop, giveUpClip]);

  // The camera is gone: a story ends as if Stop had been pressed, and before a story there is nothing to keep.
  useEffect(() => {
    const track = clip ? undefined : stream?.getVideoTracks()[0];
    const onEnded = () => {
      if (!take.current || take.current.stopping) return;
      if (take.current.storyStartAt === null) discard();
      else void stop();
    };
    track?.addEventListener('ended', onEnded);
    return () => track?.removeEventListener('ended', onEnded);
  }, [stream, clip, stop, discard]);

  // One timer for every limit, so what the clock shows and what the hook does cannot drift apart.
  const onTick = useEffectEvent(() => {
    const t = take.current;
    if (!t || t.stopping) return;
    const now = performance.now();
    const connecting = attempt.current !== null;
    if (connecting && t.storyStartAt === null) setWaitedMs(Math.floor((now - t.startedAt) / 1000) * 1000);
    const limit = limitReached({ now, recordingStartAt: t.startedAt, storyStartAt: t.storyStartAt, connecting });
    if (limit === null) return;
    // Nobody has watched the clip to its end, so a book would show little but a still picture. An admitted session was only waiting for them.
    if (clip && !clip.ended && (limit === 'stop' || attempt.current?.admitted)) giveUpClip('clip_unfinished');
    else if (limit === 'stop' && t.storyStartAt === null) { discard(); setLost('untouched'); }
    else if (limit === 'stop') void stop();
    else loseLive({ type: 'error', code: 'waiting_timeout', message: '', fatal: true });
  });
  useEffect(() => {
    if (recordingStartAt === null) return;
    const timer = setInterval(() => onTick(), TICK_MS);
    return () => clearInterval(timer);
  }, [recordingStartAt]);

  const begin = useCallback((ms: MediaStream) => {
    setSaveError(null);
    setLost(null);
    let recorder: RecordingHandle;
    try {
      recorder = startRecording(ms); // the story is never lost: recording starts before anything network-related
    } catch {
      setSaveError('We could not start recording. Please try again.');
      return; // nothing else has changed, so Start works again
    }
    const startedAt = performance.now();
    take.current = { recorder, startedAt, storyStartAt: null, slrStartAt: null, recordOnly: false, stopping: false };
    buttonsMovedAt.current = startedAt;
    transcriptRef.current = EMPTY_TRANSCRIPT;
    setTranscript(EMPTY_TRANSCRIPT);
    setRecordingStartAt(startedAt);
    setStoryStartAt(null);
    setWaitedMs(0);
    dispatch({ type: 'start' });
    if (!noAi) { connect(ms); return; }
    startStory(take.current);
    dispatch({ type: 'record_only', untranslated: true });
  }, [connect, noAi, startStory]);

  const start = useCallback(() => {
    if (stream && !take.current && !tooSoon(buttonsMovedAt.current)) begin(stream);
  }, [stream, begin]);

  const cancel = useCallback(() => {
    if (take.current?.storyStartAt === null && !take.current.stopping && attempt.current && !tooSoon(buttonsMovedAt.current)) discard();
  }, [discard]);

  /** After a failed start there is a recording, but no attempt and no story. */
  const retryLive = useCallback(() => {
    const t = take.current;
    if (!stream || !t || t.stopping || t.storyStartAt !== null || attempt.current) return;
    discard();
    begin(stream);
  }, [stream, discard, begin]);

  const untranslated = session.kind === 'failed' && refusalOf(session.code) === 'off';
  const continueWithoutLive = useCallback(() => {
    const t = take.current;
    if (!t || t.stopping || t.storyStartAt !== null || tooSoon(buttonsMovedAt.current)) return;
    void endAttempt();
    t.recordOnly = !untranslated;
    startStory(t);
    dispatch({ type: 'record_only', ...(untranslated && { untranslated }) });
  }, [endAttempt, startStory, untranslated]);

  const pressRetry = useCallback(() => { if (!tooSoon(buttonsMovedAt.current)) retryLive(); }, [retryLive]);

  const requestStop = useCallback(async () => { if (!tooSoon(buttonsMovedAt.current)) await stop(); }, [stop]);

  return {
    session, transcript, stream, camera, cameraError, retryCamera, recordingStartAt, storyStartAt, waitedMs,
    saving, saveError, recordingFailed, savedBookId, canRetrySave, sample, noAi, lost,
    /** For a try that nobody pressed: it is not held back like a double click. */
    startAgain: retryLive,
    start, cancel, retryLive: pressRetry, continueWithoutLive, stop: requestStop, retrySave: save,
  };
}

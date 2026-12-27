const PIECE_MS = 5_000;

export type Marks = { startMs: number | null; endMs: number | null };

/** The piece of the video for a new page. Until a person has marked an end of it, it is the 5 seconds before the picture on screen. */
export function pieceOf({ startMs, endMs }: Marks, nowMs: number, durationMs: number): { startMs: number; endMs: number } {
  const last = (ms: number) => Math.min(durationMs, Math.max(ms, PIECE_MS));
  if (startMs === null) {
    const end = endMs ?? last(nowMs);
    return { startMs: Math.max(0, end - PIECE_MS), endMs: end };
  }
  return { startMs, endMs: endMs ?? (nowMs > startMs ? nowMs : Math.min(durationMs, startMs + PIECE_MS)) };
}

/** "0:07", for a place in the video. */
export function atTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

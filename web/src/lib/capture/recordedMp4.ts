import type { Book } from '../book/types';

/**
 * MediaRecorder writes an MP4 as a head (`ftyp`, `moov`) and a row of pieces (`moof` and `mdat`). Each piece begins with a whole picture
 * and says when it starts. So the pieces before the signing can be left out, and a wrong time can be put right, without touching a picture.
 */
type Box = { type: string; from: number; body: number; to: number };
type Piece = { from: number; startAt: number; start: bigint; runs: Box[] };

function* boxes(view: DataView, from: number, to: number): Generator<Box> {
  for (let at = from; at + 8 <= to;) {
    let size = view.getUint32(at);
    let body = at + 8;
    if (size === 1 && at + 16 <= to) { size = Number(view.getBigUint64(at + 8)); body = at + 16; }
    if (size === 0) size = to - at;
    if (size < body - at || at + size > to) return; // cut off, or no MP4
    yield { type: String.fromCharCode(...[4, 5, 6, 7].map((i) => view.getUint8(at + i))), from: at, body, to: at + size };
    at += size;
  }
}

function inside(view: DataView, box: Box | undefined, ...path: string[]): Box | undefined {
  return path.reduce<Box | undefined>((found, type) => found && [...boxes(view, found.body, found.to)].find((b) => b.type === type), box);
}

/** The recording as pieces, or null for every file that is built in another way. */
function open(bytes: Uint8Array): { view: DataView; perSecond: number; pieces: Piece[] } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const all = [...boxes(view, 0, bytes.byteLength)];
  const clock = inside(view, all.find((b) => b.type === 'moov'), 'trak', 'mdia', 'mdhd');
  if (!clock) return null;
  const perSecond = view.getUint32(clock.body + (view.getUint8(clock.body) === 1 ? 20 : 12));
  const pieces: Piece[] = [];
  for (const moof of all.filter((b) => b.type === 'moof')) {
    const tracks = [...boxes(view, moof.body, moof.to)].filter((b) => b.type === 'traf');
    const start = inside(view, tracks[0], 'tfdt');
    if (tracks.length !== 1 || !start || view.getUint8(start.body) !== 1) return null; // with sound, or from another program
    const startAt = start.body + 4;
    pieces.push({ from: moof.from, startAt, start: view.getBigUint64(startAt), runs: [...boxes(view, tracks[0].body, tracks[0].to)].filter((b) => b.type === 'trun') });
  }
  return perSecond > 0 && pieces.length > 0 ? { view, perSecond, pieces } : null;
}

/** No two pictures less than a millisecond apart. Moves only the pictures that are too close, and never the end of the run. */
function spread(view: DataView, run: Box, least: number) {
  const flags = view.getUint32(run.body);
  const count = view.getUint32(run.body + 4);
  if (!(flags & 0x100)) return;
  const first = run.body + 8 + (flags & 0x1 ? 4 : 0) + (flags & 0x4 ? 4 : 0);
  const step = 4 * [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length;
  const lengths = Array.from({ length: count }, (_, i) => view.getUint32(first + i * step));
  if (lengths.every((l) => l >= least)) return;
  const end = lengths.reduce((sum, l) => sum + l, 0);
  if (end < count * least) return;
  let at = 0;
  const times = lengths.map((l) => { const t = at; at += l; return t; });
  for (let i = 1; i < count; i++) times[i] = Math.max(times[i], times[i - 1] + least);
  for (let i = count - 1; i > 0; i--) times[i] = Math.min(times[i], (times[i + 1] ?? end) - least);
  times.forEach((t, i) => view.setUint32(first + i * step, (times[i + 1] ?? end) - t));
}

const LEAD_MS = 500;
/** Where the signing of a story begins in its recording: at "Sign now", and a little before it for whoever does not wait. */
export const signedFrom = ({ timing }: Pick<Book, 'timing'>): number | undefined =>
  timing && Math.max(0, timing.offsetMs - timing.correctionMs - LEAD_MS);

/**
 * The recording as Sign-Speak can read it, from the last whole picture before `fromMs` on. `startMs` says where that is in the recording.
 *
 * REAL, 2026-12-27. One recording had two pictures with the same time in it, and Sign-Speak refused the whole video, twice. With 33 millionths
 * of a second between them it was read. And where the camera had given no picture for 4 or 17 seconds before the signing, every sentence came
 * back 3.5 or 16.5 seconds too early. Without the time before the signing the sentences of three recordings came back at most 1 second late.
 */
export async function signedPart(recording: Blob, fromMs: number): Promise<{ video: Blob; startMs: number }> {
  const whole = { video: recording, startMs: 0 };
  try {
    const bytes = new Uint8Array(await recording.arrayBuffer());
    const mp4 = open(bytes);
    if (!mp4) return whole;
    const { view, perSecond, pieces } = mp4;
    const toMs = (ticks: bigint) => (Number(ticks) * 1000) / perSecond;
    const begin = pieces.findLast((p, i) => i === 0 || toMs(p.start) <= fromMs) ?? pieces[0];
    const start = begin === pieces[0] ? BigInt(0) : begin.start;
    for (const piece of pieces) {
      piece.runs.forEach((run) => spread(view, run, Math.ceil(perSecond / 1000)));
      if (piece.start >= start) view.setBigUint64(piece.startAt, piece.start - start);
    }
    return { video: new Blob([bytes.subarray(0, pieces[0].from), bytes.subarray(begin.from)], { type: recording.type }), startMs: toMs(start) };
  } catch {
    return whole; // cut off in the middle, or not enough memory for a second copy
  }
}

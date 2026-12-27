/** One piece of the video. `name` completes "Play ...": "page 3", "the whole story". */
export type Clip = { id: string; startMs: number; endMs: number; name: string };

/** A shorter piece is over before the eye has found the hands. */
export const MIN_CLIP_MS = 1_200;

/** Its end is the end of the video, which only the video knows. */
export const WHOLE_STORY: Clip = { id: 'whole-story', startMs: 0, endMs: Infinity, name: 'the whole story' };
/** From the moment the signing begins. Before it, a recording shows somebody who waits for "Sign now". */
export const storyFrom = (startMs = 0): Clip => ({ ...WHOLE_STORY, startMs });
export const isWholeStory = (clip: Clip | null): boolean => clip?.id === WHOLE_STORY.id;

/** A piece that is not a page yet. It stays on the stage whatever happens to the pages. */
export const pieceClip = (startMs: number, endMs: number, name = 'this piece'): Clip => ({ id: 'piece', name, startMs, endMs });

export function clipOf(page: { startMs: number; endMs: number }, index: number, id = `page-${index + 1}`): Clip {
  return { id, name: `page ${index + 1}`, startMs: page.startMs, endMs: Math.max(page.endMs, page.startMs + MIN_CLIP_MS) };
}

/** Its page was deleted, or every page was replaced. */
export const clipIsGone = (clip: Clip | null, pages: { id: string }[]): boolean =>
  clip !== null && !isWholeStory(clip) && clip.id !== 'piece' && !pages.some((p) => p.id === clip.id);

/** Where it starts in a video of this length. A page at or behind the end of the video shows its last moment. */
export function clipStart(clip: Clip, videoMs: number): number {
  return videoMs > 0 ? Math.max(0, Math.min(clip.startMs, videoMs - MIN_CLIP_MS)) : clip.startMs;
}

export const clipEnded = (currentMs: number, clip: Clip): boolean => currentMs >= clip.endMs;

/** From 0 to 1. It stays 0 while the length is not known. */
export function clipProgress(currentMs: number, clip: Clip): number {
  const done = (currentMs - clip.startMs) / (clip.endMs - clip.startMs);
  return Math.min(1, Math.max(0, done || 0));
}

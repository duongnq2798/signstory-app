export type DurationFixer = (blob: Blob, durationMs: number) => Promise<Blob>;

export const FIX_TIMEOUT_MS = 10_000;

// Loaded only when a WebM recording is saved; the library needs browser APIs.
const defaultFixer: DurationFixer = async (blob, durationMs) => {
  const { default: fixWebmDuration } = await import('fix-webm-duration');
  return fixWebmDuration(blob, durationMs, { logger: false });
};

/**
 * MediaRecorder WebM files carry no duration, so players cannot seek in them. Write the duration in.
 * Other formats are returned unchanged. Never throws and never waits past timeoutMs: an unseekable video is better than a lost story.
 */
export async function ensureSeekable(
  blob: Blob, mime: string, durationMs: number, fix: DurationFixer = defaultFixer, timeoutMs = FIX_TIMEOUT_MS,
): Promise<Blob> {
  if (!mime.startsWith('video/webm') || !(durationMs > 0)) return blob;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
    const fixed = await Promise.race([fix(blob, durationMs), timeout]);
    return fixed && fixed.size > 0 ? new Blob([fixed], { type: blob.type || mime }) : blob;
  } catch {
    return blob;
  } finally {
    clearTimeout(timer);
  }
}

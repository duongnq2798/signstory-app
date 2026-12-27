/** The boxes of an MP4, from the front, by name. A file that is not an MP4 gives names that mean nothing. */
async function* boxesOf(file: Blob): AsyncGenerator<string> {
  for (let at = 0; at + 8 <= file.size;) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    const name = String.fromCharCode(...new Uint8Array(head.buffer, 4, 4));
    yield name;
    const size = head.getUint32(0);
    const length = size === 1 && head.byteLength === 16 ? Number(head.getBigUint64(8)) : size;
    if (length < 8) return; // 0: the rest of the file
    at += length;
  }
}

/** Chrome records an MP4 in pieces ("moof"), with no length and no index in front. */
async function isInPieces(file: Blob): Promise<boolean> {
  let first = true;
  for await (const name of boxesOf(file)) {
    if (first && name !== 'ftyp') return false;
    if (name === 'moof') return true;
    first = false;
  }
  return false;
}

/**
 * The same video as an MP4 with its length and its index in front, so that Safari can jump to every page. The pictures are copied
 * and not encoded again, and they keep their times. A file that needs no copy, or that cannot be copied, comes back as it is.
 */
export async function ordinaryMp4(video: Blob): Promise<Blob> {
  try {
    if (!(await isInPieces(video))) return video;
    const { BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output } = await import('mediabunny');
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input: new Input({ source: new BlobSource(video), formats: [MP4] }),
      output: new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }),
      trim: { start: 0 }, // without it, the first picture moves to 0
      showWarnings: false,
    });
    if (!conversion.isValid || conversion.discardedTracks.length > 0) return video;
    await conversion.execute();
    // Only the pieces go. A file that got much smaller has lost pictures: its end was missing.
    return target.buffer && target.buffer.byteLength > video.size * 0.9 ? new Blob([target.buffer], { type: video.type }) : video;
  } catch {
    return video;
  }
}

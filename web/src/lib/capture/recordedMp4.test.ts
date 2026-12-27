import { describe, expect, it } from 'vitest';
import { signedFrom, signedPart } from './recordedMp4';

const PER_SECOND = 30_000;
const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
const u64 = (n: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b; };
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((p) => [...p]));
const box = (type: string, ...body: Uint8Array[]) => { const inner = join(...body); return join(u32(inner.length + 8), new TextEncoder().encode(type), inner); };

/** One piece as Chromium writes it: data offset, flags of the first picture, then a length and a size for each picture. */
const piece = (start: number, lengths: number[], fill: number, tracks = 1) => [
  box('moof', box('mfhd', u32(0), u32(1)), ...Array.from({ length: tracks }, () => box('traf',
    box('tfhd', u32(0x020020), u32(1), u32(0)), box('tfdt', u32(0x01000000), u64(start)),
    box('trun', u32(0x000305), u32(lengths.length), u32(0), u32(0x02000000), ...lengths.flatMap((l) => [u32(l), u32(7)])),
  ))),
  box('mdat', new Uint8Array(12).fill(fill)),
];
const head = [
  box('ftyp', new TextEncoder().encode('isom')),
  box('moov', box('mvhd', new Uint8Array(20)), box('trak', box('mdia', box('mdhd', u32(0), u32(0), u32(0), u32(PER_SECOND), u32(0))))),
];
const recording = (...pieces: Uint8Array[][]) => new Blob([join(...head, ...pieces.flat())], { type: 'video/mp4;codecs=avc1' });

/** What a player reads: when every picture stands, in ticks, and the bytes of the pictures. */
async function read(video: Blob) {
  const bytes = new Uint8Array(await video.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const pictures: number[] = [];
  const data: number[] = [];
  const walk = (from: number, to: number) => {
    for (let at = from; at < to; at += view.getUint32(at)) {
      const type = new TextDecoder().decode(bytes.subarray(at + 4, at + 8));
      if (type === 'moof' || type === 'traf') walk(at + 8, at + view.getUint32(at));
      if (type === 'tfdt') pictures.push(Number(view.getBigUint64(at + 12)));
      if (type === 'trun') {
        let time = pictures.pop()!;
        for (let i = 0; i < view.getUint32(at + 12); i++) { pictures.push(time); time += view.getUint32(at + 24 + i * 8); }
      }
      if (type === 'mdat') data.push(bytes[at + 8]);
    }
  };
  walk(0, bytes.length);
  return { pictures, data };
}

describe('MOCKED: the part of a recording that is sent', () => {
  const three = () => recording(piece(0, [1000, 1000], 1), piece(30_000, [1000, 1000], 2), piece(60_000, [1000, 1000], 3));

  it('begins with the last whole picture before the signing, and says where that is', async () => {
    const { video, startMs } = await signedPart(three(), 1_700);
    expect(startMs).toBe(1_000);
    expect(await read(video)).toEqual({ pictures: [0, 1000, 30_000, 31_000], data: [2, 3] });
    expect(video.type).toBe('video/mp4;codecs=avc1');
    expect((await signedPart(three(), 2_000)).startMs).toBe(2_000);
    expect((await signedPart(three(), 99_000)).startMs).toBe(2_000);
  });
  it('is the whole recording when the signing begins in the first piece', async () => {
    const { video, startMs } = await signedPart(three(), 999);
    expect(startMs).toBe(0);
    expect(new Uint8Array(await video.arrayBuffer())).toEqual(new Uint8Array(await three().arrayBuffer()));
  });
  it('leaves out a time without pictures before the signing', async () => {
    const { video, startMs } = await signedPart(recording(piece(0, [1000, 500_000], 1), piece(501_000, [1000, 1000], 2)), 17_000);
    expect(startMs).toBe(16_700);
    expect((await read(video)).pictures).toEqual([0, 1000]);
  });

  describe('two pictures with the same time', () => {
    const times = async (...lengths: number[]) => (await read((await signedPart(recording(piece(0, lengths, 1)), 0)).video)).pictures;
    it('get a millisecond each, and every other picture keeps its time', async () => {
      expect(await times(1000, 0, 1000, 1000)).toEqual([0, 1000, 1030, 2000]);
      expect(await times(0, 0, 1000, 1000)).toEqual([0, 30, 60, 1000]);
    });
    it('also at the end of a piece, where the next one keeps its start', async () => {
      const { pictures } = await read((await signedPart(recording(piece(0, [1000, 1000, 0], 1), piece(2000, [1000], 2)), 0)).video);
      expect(pictures).toEqual([0, 1000, 1970, 2000]);
    });
    it('stay as they are where there is no room', async () => {
      expect(await times(0, 0, 40)).toEqual([0, 0, 0]);
    });
  });

  it('is the file as it is, when it is built in another way', async () => {
    for (const other of [
      new Blob(['x']), new Blob([]), new Blob([join(...head)]), new Blob([join(...piece(0, [1000], 1))]),
      recording(piece(0, [1000], 1, 2)), new Blob([join(...head, box('moof', box('traf', box('tfdt', u32(0x01000000)))))]),
    ]) expect(await signedPart(other, 0)).toEqual({ video: other, startMs: 0 });
  });
  it('is the file as it is, when it cannot be read', async () => {
    const lost = { type: 'video/mp4', arrayBuffer: async () => { throw new Error('gone'); } } as unknown as Blob;
    expect(await signedPart(lost, 0)).toEqual({ video: lost, startMs: 0 });
  });
});

describe('where the signing begins', () => {
  it('is half a second before "Sign now"', () => {
    expect(signedFrom({ timing: { offsetMs: 11_225, correctionMs: 250 } })).toBe(10_475);
    expect(signedFrom({ timing: { offsetMs: 300, correctionMs: 250 } })).toBe(0);
  });
  it('is not known for a video that somebody else recorded', () => {
    expect(signedFrom({})).toBeUndefined();
  });
});

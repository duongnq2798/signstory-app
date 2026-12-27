import { readFileSync } from 'node:fs';
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from 'mediabunny';
import { describe, expect, it } from 'vitest';
import { ordinaryMp4 } from './ordinaryMp4';

/** A test picture that ffmpeg wrote the way Chrome records: in pieces, 30 frames in 3 seconds, the first one at 0.4 s. */
const inPieces = readFileSync(new URL('./fixtures/in-pieces.mp4', import.meta.url));
const blob = (data: BlobPart, type = 'video/mp4') => new Blob([data], { type });

function boxes(data: Uint8Array): string[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const names = [];
  for (let at = 0; at < data.length; at += view.getUint32(at)) names.push(String.fromCharCode(...data.subarray(at + 4, at + 8)));
  return names;
}

async function packets(data: Uint8Array) {
  const track = await new Input({ source: new BufferSource(data), formats: ALL_FORMATS }).getPrimaryVideoTrack();
  const all = [];
  for await (const p of new EncodedPacketSink(track!).packets()) all.push({ at: Math.round(p.timestamp * 1000), type: p.type, bytes: Buffer.from(p.data).toString('base64') });
  return all;
}

describe('MOCKED: ordinaryMp4', () => {
  it('puts the index in front, and keeps every picture with its time', async () => {
    const out = await ordinaryMp4(blob(inPieces));
    const data = new Uint8Array(await out.arrayBuffer());
    expect(boxes(inPieces)).toContain('moof');
    expect(boxes(data).slice(0, 2)).toEqual(['ftyp', 'moov']);
    expect(boxes(data)).not.toContain('moof');
    expect(out.type).toBe('video/mp4');
    const after = await packets(data);
    expect(after).toEqual(await packets(inPieces));
    expect(after).toHaveLength(30);
    expect(after[0].at).toBe(400);
  });

  it('leaves alone what needs no copy, and what cannot be copied', async () => {
    const ordinary = await ordinaryMp4(blob(inPieces));
    const broken = blob(inPieces.subarray(0, 1_500));
    for (const same of [ordinary, broken, blob('webm, or anything else', 'video/webm'), blob('')]) expect(await ordinaryMp4(same)).toBe(same);
  });
});

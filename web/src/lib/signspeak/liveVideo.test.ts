import { describe, expect, it } from 'vitest';
import { withStartBitrate } from './liveVideo';

/** The shape of a Chrome answer, written by hand. It holds no address, password or fingerprint of a real call. */
const TOP = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0 1 2'];
const AUDIO = [
  'm=audio 9 UDP/TLS/RTP/SAVPF 111 63 9',
  'c=IN IP4 0.0.0.0',
  'a=mid:0',
  'a=recvonly',
  'a=rtpmap:111 opus/48000/2',
  'a=fmtp:111 minptime=10;useinbandfec=1',
  'a=rtpmap:63 red/48000/2',
  'a=fmtp:63 111/111',
  'a=rtpmap:9 G722/8000',
];
const VIDEO = [
  'm=video 9 UDP/TLS/RTP/SAVPF 96 97 102 103 104 45 46 98 99 118 119 120',
  'c=IN IP4 0.0.0.0',
  'a=mid:1',
  'a=recvonly',
  'a=rtpmap:96 VP8/90000',
  'a=rtcp-fb:96 nack pli',
  'a=rtpmap:97 rtx/90000',
  'a=fmtp:97 apt=96',
  'a=rtpmap:102 H264/90000',
  'a=rtcp-fb:102 nack pli',
  'a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42001f',
  'a=rtpmap:103 rtx/90000',
  'a=fmtp:103 apt=102',
  'a=rtpmap:104 H264/90000',
  'a=fmtp:104 level-asymmetry-allowed=1;packetization-mode=0;profile-level-id=42001f',
  'a=rtpmap:45 AV1/90000',
  'a=fmtp:45 level-idx=5;profile=0;tier=0',
  'a=rtpmap:46 rtx/90000',
  'a=fmtp:46 apt=45',
  'a=rtpmap:98 VP9/90000',
  'a=fmtp:98 profile-id=0',
  'a=rtpmap:99 rtx/90000',
  'a=fmtp:99 apt=98',
  'a=rtpmap:118 red/90000',
  'a=rtpmap:119 rtx/90000',
  'a=fmtp:119 apt=118',
  'a=rtpmap:120 ulpfec/90000',
];
const DATA = ['m=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', 'a=mid:2', 'a=sctp-port:5000'];
const sdp = (...sections: string[][]) => sections.flat().map((line) => `${line}\r\n`).join('');

describe('withStartBitrate', () => {
  it('asks for the start bitrate once per video codec, and changes nothing else', () => {
    const faster = VIDEO.flatMap((line) => {
      if (line === 'a=rtpmap:96 VP8/90000') return [line, 'a=fmtp:96 x-google-start-bitrate=2000']; // it had no fmtp line
      return /^a=fmtp:(102|104|45|98) /.test(line) ? [`${line};x-google-start-bitrate=2000`] : [line];
    });
    // Compared as one text, so rtx, red, ulpfec, the audio, the order and every CRLF have to be as they were.
    expect(withStartBitrate(sdp(TOP, AUDIO, VIDEO, DATA), 2_000)).toBe(sdp(TOP, AUDIO, faster, DATA));
  });

  it('does not add it twice', () => {
    const once = withStartBitrate(sdp(TOP, AUDIO, VIDEO, DATA), 2_000);
    expect(withStartBitrate(once, 2_000)).toBe(once);
  });

  it('changes nothing when there is no video section', () => {
    // Not even when another section names a video codec.
    const quiet = sdp(TOP, AUDIO, DATA, ['a=rtpmap:96 VP8/90000']);
    expect(withStartBitrate(quiet, 2_000)).toBe(quiet);
    expect(withStartBitrate('', 2_000)).toBe('');
  });

  it('keeps payload types apart that begin with the same digits', () => {
    const video = ['m=video 9 UDP/TLS/RTP/SAVPF 100 10', 'a=rtpmap:100 rtx/90000', 'a=fmtp:100 apt=10', 'a=rtpmap:10 VP8/90000'];
    expect(withStartBitrate(sdp(video), 500)).toBe(sdp([...video, 'a=fmtp:10 x-google-start-bitrate=500']));
  });

  it('sets no lowest bitrate, so a slow connection can still go lower', () => {
    expect(withStartBitrate(sdp(TOP, AUDIO, VIDEO, DATA), 2_000)).not.toMatch(/min-bitrate/);
  });
});

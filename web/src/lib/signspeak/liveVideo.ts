/**
 * Asks Chrome to start sending at this bitrate. By itself it starts low, with a smaller picture, and a short story is
 * over before it has sped up. Firefox takes the answer but ignores the wish.
 * There is no lowest bitrate on purpose: a slow connection must still be able to go lower.
 */
export function withStartBitrate(answerSdp: string, kbps: number): string {
  const param = `x-google-start-bitrate=${kbps}`;
  const speedUp = (section: string) => {
    if (!section.startsWith('m=video')) return section;
    const codecs = [...section.matchAll(/^a=rtpmap:(\d+) (?:VP8|VP9|H264|AV1)\//gim)].map((m) => m[1]);
    return codecs.reduce((sdp, codec) => {
      const settings = new RegExp(`^a=fmtp:${codec} .*$`, 'm');
      if (settings.test(sdp)) return sdp.replace(settings, (line) => (line.includes('x-google-start-bitrate=') ? line : `${line};${param}`));
      return sdp.replace(new RegExp(`^a=rtpmap:${codec} .*$`, 'm'), (line) => `${line}\r\na=fmtp:${codec} ${param}`);
    }, section);
  };
  return answerSdp.split(/^(?=m=)/m).map(speedUp).join('');
}

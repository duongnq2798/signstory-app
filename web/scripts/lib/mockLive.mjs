// MOCKED live service for smokes. Nothing here reaches Sign-Speak: our session route and the call endpoint are answered
// inside the browser, RTCPeerConnection is a fake that the test drives, and every other request that leaves the app is blocked.

/** Runs in the page before the app does. The test drives it through window.mockLive. */
function fakeBrowserParts({ cameraBlocked }) {
  const calls = [];
  const last = () => calls.at(-1);
  class FakeChannel extends EventTarget {
    readyState = 'connecting';
    onmessage = null;
    sent = [];
    send(data) { this.sent.push(JSON.parse(data).type); }
    close() { this.readyState = 'closed'; }
  }
  window.RTCPeerConnection = class extends EventTarget {
    iceGatheringState = 'complete';
    connectionState = 'new';
    localDescription = null;
    channel = new FakeChannel();
    constructor() { super(); calls.push(this); }
    createDataChannel() { return this.channel; }
    addTransceiver() {}
    async createOffer() { return { type: 'offer', sdp: 'MOCKED' }; }
    async setLocalDescription(offer) { this.localDescription = offer; }
    async setRemoteDescription() { this.connectionState = 'connected'; this.channel.readyState = 'open'; }
    close() { this.connectionState = 'closed'; }
  };
  const count = { cameras: 0, recorders: 0 };
  const devices = navigator.mediaDevices;
  if (devices) {
    const open = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (constraints) => {
      count.cameras++;
      if (cameraBlocked) throw new DOMException('MOCKED', 'NotAllowedError');
      return open(constraints);
    };
  }
  window.MediaRecorder = class extends window.MediaRecorder {
    constructor(...args) { super(...args); count.recorders++; }
  };
  window.mockLive = {
    count,
    /** The state of every call so far, oldest first. */
    calls: () => calls.map((c) => ({ state: c.connectionState, sent: c.channel.sent })),
    isOpen: () => last()?.channel.readyState === 'open',
    /** An event from the service, on the newest call. Use -2 for the call before it. */
    say: (event, n = -1) => calls.at(n).channel.onmessage?.({ data: JSON.stringify(event) }),
    drop: () => { last().connectionState = 'failed'; last().dispatchEvent(new Event('connectionstatechange')); },
    allowCamera: () => { cameraBlocked = false; },
  };
}

/** Chromium's test picture as the camera. Without the second flag the headless browser refuses every camera request. */
export const FAKE_CAMERA = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];

const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Location' };
const json = (body, status = 200) => ({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
const refusal = (status, code) => json({ error: { code, message: 'MOCKED' } }, status);

/**
 * `live.refuseWith = 429` makes the session route refuse, 403 says that the consent does not count, a string such as 'translation_off'
 * is the code of the refusal, and a promise in `live.hold`
 * keeps the answer back. `live.asked` counts the requests to that route, `live.hungUp` the calls the app has ended.
 * Every upload is refused, so no translation begins. With `live.reading = { segments: null }` one begins and goes on until the
 * test puts sentences there. `live.jobs` counts them.
 */
export async function mockLiveService(context, baseUrl, { cameraBlocked = false } = {}) {
  const live = { refuseWith: null, hold: null, asked: 0, hungUp: 0, reading: null, jobs: 0 };
  const home = new URL(baseUrl).origin;
  await context.addInitScript(fakeBrowserParts, { cameraBlocked });
  await context.route((url) => url.protocol.startsWith('http') && url.origin !== home, (route) => route.abort());
  // No upload and no translation may get through from a mocked story.
  live.translations = new Set(); // one file name per translation the app has begun, also when its upload is tried twice
  await context.route('**/api/blob/upload', (route) => {
    live.translations.add(route.request().postDataJSON().payload.pathname.replace(/-2(?=\.\w+$)/, ''));
    return route.fulfill(live.reading
      ? json({ type: 'blob.generate-client-token', clientToken: 'vercel_blob_client_mocked_token' }) : refusal(503, 'upload_failed'));
  });
  await context.route('https://vercel.com/api/blob/**', (route) => {
    const pathname = new URL(route.request().url()).searchParams.get('pathname');
    const url = `https://mocked.public.blob.vercel-storage.com/${pathname}`;
    return route.fulfill(json({ url, downloadUrl: url, pathname, contentType: 'video/webm', contentDisposition: 'inline' }));
  });
  await context.route('**/api/blob/tmp', (route) => route.fulfill({ status: 204 }));
  await context.route('**/api/translate**', (route) => {
    const method = route.request().method();
    if (method === 'DELETE') return route.fulfill({ status: 204 });
    if (!live.reading) return route.fulfill(refusal(503, 'translate_failed'));
    if (method === 'POST') { live.jobs++; return route.fulfill(json({ id: 'mocked-job' })); }
    const { segments } = live.reading;
    return route.fulfill(json(segments ? { status: 'completed', segments } : { status: 'pending' }));
  });
  await context.route('**/api/realtime/session', async (route) => {
    live.asked++;
    await live.hold;
    const agreed = 'x-signstory-consent' in route.request().headers(); // the real route refuses a request without it, too
    const refuseWith = agreed ? live.refuseWith : 403;
    if (typeof refuseWith === 'string') return route.fulfill(refusal(503, refuseWith));
    return route.fulfill(refuseWith
      ? refusal(refuseWith, refuseWith === 403 ? 'consent_required' : 'rate_limited')
      : { status: 200, contentType: 'application/json', body: JSON.stringify({ clientSecret: 'mocked', expiresAt: 0, iceServers: [] }) });
  });
  await context.route('https://api.sign-speak.com/v1/realtime/calls**', (route) => {
    if (route.request().method() !== 'DELETE') {
      return route.fulfill({ status: 201, headers: { ...cors, Location: '/v1/realtime/calls/mocked' }, body: 'MOCKED' });
    }
    live.hungUp++;
    return route.fulfill({ status: 204, headers: cors });
  });
  return live;
}

/** Waits for the call to be open, then lets the service say something. */
export async function say(page, event) {
  await page.waitForFunction(() => window.mockLive.isOpen(), null, { timeout: 30_000 });
  await page.evaluate((e) => window.mockLive.say(e), event);
}

export const WAITING = (position) => ({ type: 'session.waiting', queue_position: position });
export const ADMITTED = { type: 'session.admitted', session: { id: 'mocked' } };
export const ENDED = { type: 'session.ended', reason: 'expired' };
export const ACTIVITY = (state) => ({ type: 'sign_activity_detection.activity', state });

/** Fixture sentences, not IRIS output. */
export const STORY = [
  'MOCKED: my dog ran away.', 'MOCKED: I looked everywhere.', 'MOCKED: I asked my neighbor.',
  'MOCKED: we walked to the park.', 'MOCKED: then I found him.', 'MOCKED: he was happy to see me.',
];
let ids = 0;
const transcript = (type, sentences) => ({
  type, item_id: 'item_mock', model: 'iris.5.view', text: sentences.join(' '),
  segments: sentences.map((text, n) => ({ id: `seg_mock_${ids++}`, start: n * 0.4, end: n * 0.4 + 0.3, text })),
});
/** Provisional text: the whole text so far in one segment, with a new id each time. */
export const DELTA = (text) => transcript('slr.transcript.delta', [text]);
/** The final text: one segment per sentence, each with its own time. */
export const DONE = (sentences) => ({ ...transcript('slr.transcript.done', sentences), confidence: 0.9 });

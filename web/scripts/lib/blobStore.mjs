// MOCKED: a store on this computer that speaks the part of the Vercel Blob protocol a browser upload uses, with a chosen habit:
//   fast   takes everything at once                     still  takes a third, then nothing for `stillMs`, then the rest
//   slow   takes `rate` bytes a second                  http1  speaks HTTP/1.1 only, like some school filters
// The browser reaches it under the real address, through `args`. In front of the app stands a small server that answers the four
// routes that would need the real store or Sign-Speak, writes down who asked for what, and hands everything else on.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import http2 from 'node:http2';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));

/** A certificate for this run only. Needs openssl on the PATH (Git for Windows has it). */
function certificate() {
  const dir = mkdtempSync(join(tmpdir(), 'signstory-store-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=vercel.com', '-keyout', 'key.pem', '-out', 'cert.pem'],
      { cwd: dir, stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
    return { key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function startStore({ habit = 'fast', rate = 250_000, stillMs = 20_000 } = {}) {
  const uploads = [];
  const handler = async (req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
    const size = Number(req.headers['x-content-length'] ?? req.headers['content-length'] ?? 0);
    const upload = { http: req.httpVersion, size, got: 0, done: false };
    uploads.push(upload);
    let stood = false;
    try {
      for await (const chunk of req) {
        upload.got += chunk.length;
        if (habit === 'slow') await wait((chunk.length / rate) * 1000);
        if (habit === 'still' && !stood && upload.got > size / 3) { stood = true; await wait(stillMs); }
      }
    } catch { return; } // the browser has ended it
    upload.done = true;
    const pathname = new URL(req.url, 'https://vercel.com').searchParams.get('pathname');
    const url = `https://store.public.blob.vercel-storage.com/${pathname}`;
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' });
    res.end(JSON.stringify({ url, downloadUrl: url, pathname, contentType: 'video/webm', contentDisposition: 'inline', etag: 'x' }));
  };
  const server = habit === 'http1'
    ? https.createServer({ ...certificate(), ALPNProtocols: ['http/1.1'] }, handler)
    : http2.createSecureServer({ ...certificate(), settings: { initialWindowSize: 65_535 } }, handler);
  const port = await listen(server);
  return { uploads, args: [`--host-resolver-rules=MAP vercel.com:443 127.0.0.1:${port}`, '--ignore-certificate-errors'], close: () => server.close() };
}

export const SHARE_ID = 'mocked-share-id-000000';

export async function startFront(appUrl) {
  const asked = [];
  const app = new URL(appUrl);
  const json = (res, body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, app);
    if (pathname.startsWith('/api/')) asked.push(`${req.method} ${pathname}`);
    if (pathname === '/api/share') {
      req.resume();
      return json(res, { id: SHARE_ID, url: `http://${req.headers.host}/s/${SHARE_ID}`, expiresAt: Date.now() + 7 * 86_400_000, revokeToken: 'mocked' });
    }
    if (pathname === '/api/blob/upload') { req.resume(); return json(res, { type: 'blob.generate-client-token', clientToken: 'vercel_blob_client_store_mocked' }); }
    if (pathname === '/api/translate') { req.resume(); return json(res, { id: 'mocked-job' }); }
    if (pathname.startsWith('/api/')) { req.resume(); return json(res, { ok: true, status: 'running' }); }
    const on = http.request({ host: app.hostname, port: app.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    on.on('error', () => res.destroy());
    req.pipe(on);
  });
  const port = await listen(server);
  return { url: `http://localhost:${port}`, asked, close: () => { server.close(); server.closeAllConnections(); } };
}

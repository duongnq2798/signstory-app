// MOCKED: the way of a video into the file storage, answered inside the browser.

export const reply = (body, status = 200) => (route) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

/** The address of every copy that this storage holds. */
export const COPY = 'https://mocked.example/video';

export async function mockUpload(page) {
  await page.route('**/api/blob/upload', reply({ type: 'blob.generate-client-token', clientToken: 'vercel_blob_client_mocked_token' }));
  await page.route('https://vercel.com/api/blob/**', reply({ url: COPY, downloadUrl: COPY, pathname: 'video', contentType: 'video/webm', contentDisposition: 'inline' }));
}

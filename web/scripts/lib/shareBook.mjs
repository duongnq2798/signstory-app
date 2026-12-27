// MOCKED: shares a finished book on its share screen, so another smoke can go on from there. The link is answered inside the browser.
import { stored } from './seed.mjs';

const TOKEN = 'mocked-revoke';

/** Is the link in the book, with the token that takes it back? */
export const isShared = async (page, id) => (await stored(page, 'books', id))?.share?.revokeToken === TOKEN;

/** The caller answers the upload of the video. True once the link is in the book. */
export async function shareBook(page, baseUrl, id) {
  await page.route('**/api/share', (route) => route.fulfill({
    json: { id: 'mockedshareid', url: `${baseUrl}/s/mockedshareid`, revokeToken: TOKEN, expiresAt: Date.now() + 7 * 86_400_000 },
  }));
  await page.goto(`${baseUrl}/book/${id}/share`);
  const share = page.getByRole('button', { name: 'Share with family', exact: true });
  await share.waitFor({ timeout: 15_000 });
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await share.click();
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await isShared(page, id)) return true;
  return false;
}

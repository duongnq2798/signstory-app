/** The question that stands before anything that sends a video. */
export const termsQuestion = (page) => page.getByRole('heading', { name: 'Before your video leaves this device' });

/** Ticks the box and goes on. A tab is asked once, so a smoke needs this on its first visit only. */
export async function acceptTerms(page) {
  await page.getByRole('checkbox', { name: "I accept Sign-Speak's user agreement and privacy policy." }).check();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
}

/** The sample shows nobody who could be asked, so it needs one press and no box. */
export const sampleQuestion = (page) => page.getByRole('heading', { name: 'This sample uses live translation' });
export const acceptSampleTerms = (page) => page.getByRole('button', { name: 'I accept both documents. Go on', exact: true }).click();

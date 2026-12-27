import type { ConsentFor } from './consent';
import { EULA_URL, PRIVACY_URL } from './consentTerms';

/** Whoever is in the video. The sample shows nobody who could be asked. */
export type Signer = Exclude<ConsentFor, 'sample'>;

// The question before a camera opens and the About page say the same, so the words stand here once.
export const TEMPORARY_COPY: Record<Signer, string> = {
  self: 'After you stop, we send the whole video once more for a second reading. For that, a copy passes through our storage. We delete it after the reading, within about a day at the latest.',
  video: 'If we translate a whole video, a copy passes through our storage. We delete it after the translation, within about a day at the latest.',
};

/** `recorded`: the video is there already, so nothing is left to stop. */
export const whatHappens = (who: Signer, recorded: boolean) => [
  'Your video goes to Sign-Speak. Its AI turns the signing into English.',
  'Sign-Speak may keep the video and use it to train and improve its AI. You cannot take this back later, even if you delete your book here.',
  TEMPORARY_COPY[recorded ? 'video' : who],
  'Your book stays in this browser until you share it.',
];

export const SAMPLE_FACTS = [
  'The sample video goes to Sign-Speak. Its AI turns the signing into English.',
  'Nothing of you is sent. Your camera stays off.',
];
export const SAMPLE_AGE = 'You need to be 13 or older. If you are under 18, your parent or guardian has to accept both documents for you.';

export const DOCUMENTS = [
  { name: 'Sign-Speak user agreement (EULA)', href: EULA_URL },
  { name: 'Sign-Speak privacy policy', href: PRIVACY_URL },
];

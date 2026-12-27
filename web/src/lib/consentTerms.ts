// Shared by the browser and the server. It stands apart from consent.ts, because a route may not import a React hook.
export const EULA_URL = 'https://develop.sign-speak.com/eula';
export const PRIVACY_URL = 'https://develop.sign-speak.com/privacy';

/** The date of both documents. When they change, change it here, and everybody is asked again. */
export const CONSENT_VERSION = '2024-04-09';
export const CONSENT_HEADER = 'x-signstory-consent';

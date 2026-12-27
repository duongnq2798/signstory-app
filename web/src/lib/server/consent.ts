import 'server-only';
import { CONSENT_HEADER, CONSENT_VERSION } from '@/lib/consentTerms';

/** True when the tab that sent the request holds a consent to the documents as they are now. A script can fake it, like the Origin. */
export function hasConsentHeader(req: Request): boolean {
  return req.headers.get(CONSENT_HEADER) === CONSENT_VERSION;
}

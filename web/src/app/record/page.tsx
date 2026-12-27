'use client';
import { SignScreen } from '@/components/SignScreen';
import { useSignSession } from '@/lib/session/useSignSession';

/** A book without AI: the camera records, and nothing leaves this device. So nobody has to accept anything first. */
export default function RecordPage() {
  const session = useSignSession(undefined, { noAi: true });
  return (
    <SignScreen session={session} heading="Make a book without AI">
      <p>Your video stays on this device. You write the English yourself, or keep a page in ASL only.</p>
    </SignScreen>
  );
}

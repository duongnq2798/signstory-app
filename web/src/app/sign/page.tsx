'use client';
import { SignScreen } from '@/components/SignScreen';
import { useSignSession } from '@/lib/session/useSignSession';

export default function SignPage() {
  const session = useSignSession();
  return (
    <SignScreen session={session} heading="Sign your story">
      <p>Rest your hands for a moment after each sentence. Each sentence becomes a page.</p>
    </SignScreen>
  );
}

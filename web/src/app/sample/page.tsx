'use client';
import { SignScreen } from '@/components/SignScreen';
import { SAMPLE } from '@/lib/sample';
import { useSignSession } from '@/lib/session/useSignSession';

export default function SamplePage() {
  const session = useSignSession({ kind: 'clip', url: SAMPLE.clipUrl });
  return (
    <SignScreen session={session} heading={SAMPLE.action}>
      <p>{SAMPLE.about}</p>
    </SignScreen>
  );
}

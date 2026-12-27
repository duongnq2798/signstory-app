import type { Metadata } from 'next';
import { ConsentGate } from '@/components/ConsentGate';
import { SAMPLE } from '@/lib/sample';

export const metadata: Metadata = { title: SAMPLE.action };

/** The sample uses the live service, so it asks too, but in one press. */
export default function SampleLayout({ children }: LayoutProps<'/sample'>) {
  return <ConsentGate who="sample">{children}</ConsentGate>;
}

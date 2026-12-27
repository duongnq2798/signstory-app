import type { Metadata } from 'next';
import { ConsentGate } from '@/components/ConsentGate';

export const metadata: Metadata = { title: 'Sign a story' };

/** The gate stands around the page, because the page opens the camera as soon as it is there. */
export default function SignLayout({ children }: LayoutProps<'/sign'>) {
  return <ConsentGate who="self">{children}</ConsentGate>;
}

import type { Metadata } from 'next';
import { ConsentGate } from '@/components/ConsentGate';

export const metadata: Metadata = { title: 'Upload a signed video' };

/** The tick here is about the person in the video, who may not be the person at this screen. */
export default function UploadLayout({ children }: LayoutProps<'/upload'>) {
  return <ConsentGate who="video">{children}</ConsentGate>;
}

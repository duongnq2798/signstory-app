import type { Metadata } from 'next';
import Link from 'next/link';
import { SampleFamily } from '@/components/SampleFamily';
import { TopBar } from '@/components/look/TopBar';
import { Screen } from '@/components/ui/Screen';
import '../../first.css';

export const metadata: Metadata = { title: 'What the family sees' };

/** The family page of the sample book. It never ends, and it needs no server. */
export default function SampleFamilyPage() {
  return (
    <Screen width="stage" desk="family">
      <TopBar />
      <SampleFamily />
      <footer className="mt-3! flex flex-wrap items-center gap-x-8 pb-3">
        <p>Made with <Link href="/" className="inline-block py-2.5 font-semibold underline underline-offset-4">SignStory</Link>, a book you sign and write.</p>
        <Link href="/about" className="inline-flex min-h-11 min-w-11 items-center font-semibold underline-offset-4 hover:underline sm:ml-auto">About</Link>
      </footer>
    </Screen>
  );
}

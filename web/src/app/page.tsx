import type { Metadata } from 'next';
import Link from 'next/link';
import { FirstScreen } from '@/components/FirstScreen';
import { HowItWorks } from '@/components/HowItWorks';
import { TopBar } from '@/components/look/TopBar';
import { Shelf } from '@/components/Shelf';
import { Screen } from '@/components/ui/Screen';
import { isSwitchedOff } from '@/lib/server/limits';
import { KEEP_EARLY_WORDS } from '@/lib/earlyWords';
import './first.css';

export const metadata: Metadata = { title: { absolute: 'SignStory: Sign a story. Get a book.' } };

const LINK = 'inline-flex min-h-11 items-center underline-offset-4 hover:underline';

export default function FirstPage() {
  return (
    <Screen width="stage" desk="student">
      <script dangerouslySetInnerHTML={{ __html: KEEP_EARLY_WORDS }} />
      <TopBar>
        <Link href="/upload" className={`${LINK} max-sm:hidden`}>Upload a signed video</Link>
        <a href="#books" className={LINK}>Your books</a>
        <Link href="/about" prefetch={false} className={`${LINK} max-sm:hidden`}>About</Link>
      </TopBar>
      <FirstScreen watch={!isSwitchedOff('TRANSLATION_OFF')} />
      <Shelf />
      <HowItWorks />
      <footer className="mt-14! flex flex-wrap items-baseline gap-x-8 gap-y-1 pb-6">
        <p>A prototype made for the IRIS 5 Hackathon, December 2026.</p>
        <p>Best in Chrome or Edge on a computer.</p>
        <Link href="/about" prefetch={false} className={`${LINK} font-semibold sm:ml-auto`}>About</Link>
      </footer>
    </Screen>
  );
}

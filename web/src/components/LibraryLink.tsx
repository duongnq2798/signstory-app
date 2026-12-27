'use client';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { Mark } from './look/Mark';
import { Button } from './ui/Button';
import { useBackGuard } from './useLeaveGuard';

export function LeavePrompt({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const question = useId();
  const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => { stay.current?.focus(); }, []);
  return (
    <div role="group" aria-labelledby={question} className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:pb-2">
      <p id={question} className="font-semibold">Leave now? This recording will be lost.</p>
      <div className="flex gap-2">
        <Button ref={stay} onClick={onStay} aria-describedby={question} className="min-h-11!">Stay</Button>
        <Button onClick={onLeave} className="min-h-11!">Leave</Button>
      </div>
    </div>
  );
}

/** The mark and the name lead home, as on every screen. While a recording can be lost, they and the Back button ask first, right here. */
export function LibraryLink({ atRisk, onLeave }: { atRisk: boolean; onLeave: () => void }) {
  const [asking, setAsking] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  useBackGuard(atRisk && !asking, () => setAsking(true)); // once the question is there, Back leaves: nobody gets stuck
  return (
    <div className="flex flex-wrap items-center gap-x-8">
      <Link ref={link} href="/" className="inline-flex min-h-11 shrink-0 items-center gap-2.5 font-book text-[1.375rem] leading-none font-semibold"
        onNavigate={(e) => { if (atRisk) { e.preventDefault(); setAsking(true); } }}>
        <Mark />SignStory
      </Link>
      {asking && atRisk && <LeavePrompt onStay={() => { setAsking(false); link.current?.focus(); }} onLeave={onLeave} />}
    </div>
  );
}

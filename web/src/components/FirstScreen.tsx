'use client';
import { useEffect, useState } from 'react';
import { SAMPLE } from '@/lib/sample';
import { SAMPLE_PAGES, SAMPLE_RUN } from '@/lib/sampleBook';
import { SampleBook, sampleClip } from './SampleBook';
import { Button, ButtonLink } from './ui/Button';
import { useClipPlayer } from './useClipPlayer';

/** The promise, the ways in, and the sample book. `watch`: /sample can show the signer live. Without it the book plays. */
export function FirstScreen({ watch }: { watch: boolean }) {
  const player = useClipPlayer();
  const [at, setAt] = useState(0);
  const { show } = player;
  useEffect(() => show(sampleClip(SAMPLE_PAGES, 0)), [show]); // so that the first Play plays page 1, and loads nothing before it
  const go = (to: number) => {
    if (to === at) return;
    setAt(to);
    show(sampleClip(SAMPLE_PAGES, to));
  };
  const play = () => {
    setAt(0);
    document.getElementById('sample-book')?.scrollIntoView({ block: 'nearest' });
    player.play(sampleClip(SAMPLE_PAGES, 0));
  };

  return (
    <div className="first book-size">
      <div className="first-head">
        <h1 className="promise">Sign a story.<br />Get a book.</h1>
        <div className="first-ways">
          <p className="first-who">For Deaf students who tell stories in ASL, and the families who read them.</p>
          <p className="pencil text-pencil-desk"><span>AI drafts the English in pencil.</span></p>
          <p className="ink">The student writes it in ink.</p>
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <ButtonLink kind="main" href="/sign">Sign a story</ButtonLink>
            {watch ? <ButtonLink kind="plain" href="/sample">{SAMPLE.action}</ButtonLink> : <Button kind="plain" onClick={play}>Watch a sample signer</Button>}
            {watch && <p className="-mt-1 basis-full px-1 text-[0.9375rem]">No camera needed.</p>}
            <ButtonLink kind="quiet" href="/upload" className="sm:hidden!">Upload a signed video</ButtonLink>
          </div>
        </div>
      </div>
      <link rel="preload" as="image" href={SAMPLE_RUN.pages[0].still} fetchPriority="high" />
      <SampleBook pages={SAMPLE_PAGES} at={at} onGo={go} player={player} />
    </div>
  );
}

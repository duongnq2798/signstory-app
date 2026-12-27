'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { focusHeading } from '@/lib/focusHeading';
import { giveConsent, useConsent, type ConsentFor } from '@/lib/consent';
import { DOCUMENTS, SAMPLE_AGE, SAMPLE_FACTS, whatHappens, type Signer } from '@/lib/consentWords';
import { Button, ButtonLink } from './ui/Button';
import { Tick } from './ui/Field';
import { Screen } from './ui/Screen';
import { Sheet } from './look/Sheet';
import { TopBar } from './look/TopBar';

const TICK: Record<Signer, string> = {
  self: "I am 13 or older. If I am under 18, my parent or guardian has accepted both documents for me. I accept Sign-Speak's user agreement and privacy policy.",
  video: "The person signing in this video agrees and is 13 or older. If they are under 18, their parent or guardian has accepted both documents for them. I accept Sign-Speak's user agreement and privacy policy.",
};

type QuestionProps = { who: ConsentFor; recorded: boolean; wholeScreen: boolean; onCancel?: () => void };

function Question({ who, recorded, wholeScreen, onCancel }: QuestionProps) {
  const [ticked, setTicked] = useState(false);
  const [missing, setMissing] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const id = useId();
  // On a page that is already open, the question takes the place of what was pressed, and the focus follows.
  useEffect(() => { if (!wholeScreen) title.current?.focus(); }, [wholeScreen]);

  /** The question can be longer than the window. What takes its place begins where it began, so show that. */
  const leave = (then: () => void) => {
    title.current?.scrollIntoView({ block: 'center' });
    then();
  };
  const goOn = () => {
    if (ticked) return leave(() => giveConsent(who));
    setMissing(true);
    box.current?.focus();
  };

  const Title = wholeScreen ? 'h1' : 'h2';
  const heading = (
    <Title ref={title} id={`${id}-title`} tabIndex={-1} className={wholeScreen ? '' : 'text-xl'}>
      {who === 'sample' ? 'This sample uses live translation' : 'Before your video leaves this device'}
    </Title>
  );
  const documents = (
    <ul className="-mx-2 flex flex-wrap gap-x-3">
      {DOCUMENTS.map(({ name, href }) => (
        <li key={href}>
          <ButtonLink kind="quiet" href={href} target="_blank" rel="noopener">{name}<span className="sr-only"> (opens in a new tab)</span></ButtonLink>
        </li>
      ))}
    </ul>
  );
  const notNow = onCancel && <Button onClick={() => leave(onCancel)}>Not now</Button>;
  const content = who === 'sample' ? (
    <>
      {SAMPLE_FACTS.map((line) => <p key={line} className="text-lg">{line}</p>)}
      <div className="space-y-1">
        <p>{SAMPLE_AGE}</p>
        {documents}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button kind="main" onClick={() => leave(() => giveConsent(who))}>I accept both documents. Go on</Button>
        {notNow}
      </div>
    </>
  ) : (
    <>
      <ul className="list-disc space-y-2 pl-5">
        {whatHappens(who, recorded).map((line) => <li key={line}>{line}</li>)}
      </ul>
      <div>
        <p>Read them first:</p>
        {documents}
      </div>
      <div className="space-y-2">
        <Tick ref={box} checked={ticked} onChange={(e) => { setTicked(e.target.checked); setMissing(false); }}
          aria-invalid={missing || undefined} aria-describedby={missing ? `${id}-missing` : undefined}>
          {TICK[who]}
        </Tick>
        {missing && <p id={`${id}-missing`} role="alert" className="font-medium text-problem">Tick the box to continue.</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button kind="main" onClick={goOn}>Continue</Button>
        {notNow}
        {wholeScreen && who === 'self' && <ButtonLink kind="quiet" href="/record">Make a book without AI</ButtonLink>}
      </div>
    </>
  );
  if (wholeScreen) {
    return (
      <Screen desk="student">
        <TopBar />
        <header className="pt-3 pb-3">{heading}</header>
        <Sheet className="space-y-4 max-sm:-mx-(--pad)">{content}</Sheet>
      </Screen>
    );
  }
  if (onCancel) return <section aria-labelledby={`${id}-title`} className="space-y-4 pt-2">{heading}{content}</section>; // inside a box of the page
  return ( // above the page
    <section aria-labelledby={`${id}-title`} className="w-full bg-surface px-(--pad) py-5">
      <div className="mx-auto max-w-3xl space-y-4">{heading}{content}</div>
    </section>
  );
}

type GateProps = {
  who: ConsentFor; children: ReactNode;
  /** The video is there already, so nothing is left to stop. */
  recorded?: boolean;
  /** For a gate inside a page. */
  onCancel?: () => void;
};

/** Lets nothing behind it start, such as the camera, before the terms are accepted. */
export function ConsentGate({ who, children, recorded = who === 'video', onCancel }: GateProps) {
  const agreed = useConsent(who);
  // Once open, the page behind the gate stays: when the server asks again, a recording must not be lost.
  const [opened, setOpened] = useState(false);
  if (agreed && !opened) setOpened(true);
  // The button that was pressed is gone, and the screen behind it begins at its heading.
  const asked = useRef(false);
  useEffect(() => {
    if (agreed === false && !onCancel && !opened) asked.current = true;
    if (!agreed || !asked.current) return;
    asked.current = false;
    if (document.activeElement === document.body) focusHeading(document);
  }, [agreed, opened, onCancel]);

  if (agreed === null) return <Screen desk="student" aria-busy />;
  return (
    <>
      {!agreed && <Question who={who} recorded={recorded} wholeScreen={!onCancel && !opened} onCancel={onCancel} />}
      {(agreed || opened) && children}
    </>
  );
}

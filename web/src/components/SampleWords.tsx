'use client';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Line } from '@/lib/book/line';
import { markOther } from '@/lib/book/readings';
import { SAMPLE } from '@/lib/sample';
import { EXAMPLE_SENTENCE, SAMPLE_LABEL, SAMPLE_RUN, runDate, type SamplePage } from '@/lib/sampleBook';
import { MAX_LINE_CHARS, tidyLine, useVisitorDraft, useVisitorLine, writeDraft, writeLine } from '@/lib/visitorLine';
import { Disclaimer } from './Disclaimer';
import { PageLine } from './PageLine';
import { Marked } from './TwoReadings';
import { Button, ButtonLink } from './ui/Button';
import { Icon } from './ui/Icon';
import { useLateConfirm } from './ui/useLateConfirm';

const pencil = (text: string): Line => ({ kind: 'pencil', text, by: 'iris' });

/** Two short labels on one line: who wrote it, and who has checked it. */
export function DraftLabel() {
  return (
    <span className="flex flex-wrap items-center gap-x-4">
      {SAMPLE_LABEL.draft}
      <span className="inline-flex items-center gap-1.5"><Icon name="check" className="size-4" />{SAMPLE_LABEL.checked}</span>
    </span>
  );
}

/** A browser without `field-sizing` gets its height from here. */
function useGrowing(value: string) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el || CSS.supports('field-sizing', 'content')) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 3}px`;
  }, [value]);
  return field;
}

/** Page 1: the visitor turns the pencil line into their own sentence in ink. */
export function WriteLine({ page }: { page: SamplePage }) {
  const id = useId();
  const mine = useVisitorLine();
  const draft = useVisitorDraft();
  const [empty, setEmpty] = useState(false);
  const [before, setBefore] = useState<Line>(); // a sentence from an earlier visit is there without a pen
  const text = draft ?? mine ?? EXAMPLE_SENTENCE;
  const field = useGrowing(text);
  const button = useRef<HTMLButtonElement>(null);
  const inInk = mine !== null;
  const full = text.length >= MAX_LINE_CHARS;
  const same = inInk && tidyLine(text) === mine;
  const [sureInk, surePencil] = [useLateConfirm(inInk), useLateConfirm(!inInk)];
  const sure = sureInk || surePencil;

  const shown: Line = inInk ? { kind: 'ink', text: mine } : pencil(page.text);

  const write = () => {
    const line = tidyLine(text);
    setEmpty(!line);
    if (!line) { field.current?.focus(); return; }
    setBefore(shown);
    writeLine(line);
    writeDraft(null); // the field shows the sentence of the book now
  };
  const rub = () => {
    writeDraft(text);
    setBefore(shown);
    writeLine(null);
  };

  return (
    <>
      <PageLine line={shown} checked={false} size="page" label={inInk ? SAMPLE_LABEL.yours : <DraftLabel />} swap={before && { from: before, pen: button }} />
      <div className="mt-2 grid">
        <div className={`col-start-1 row-start-1 ${inInk ? 'invisible' : ''}`}><Disclaimer /></div>
        <div role="status" className="col-start-1 row-start-1">
          {inInk && (
            <div className={before ? 'after-ink' : ''}>
              <p className="text-sm/snug text-soft">You wrote this page. The AI&apos;s words are gone from it.</p>
              <ButtonLink kind="quiet" href="/s/sample" className="-ml-2">See what the family sees<Icon name="right" className="size-4" /></ButtonLink>
            </div>
          )}
        </div>
      </div>
      <div className="mt-auto pt-3">
        <label htmlFor={id} className="mb-1 block text-[0.9375rem]/snug font-semibold text-pretty">Your turn. Example sentence. You can change it.</label>
        <textarea id={id} ref={field} rows={1} value={text} maxLength={MAX_LINE_CHARS} aria-invalid={empty || undefined} aria-describedby={empty ? `${id}-error` : undefined}
          onChange={(e) => { writeDraft(e.target.value); setEmpty(false); }}
          onBlur={(e) => { e.target.scrollTop = 0; }} // no row is cut in half when nobody types
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            e.preventDefault(); // one sentence, so Enter writes it
            if (!e.repeat && !same && sure) write();
          }}
          className="sample-field min-h-11 w-full rounded-box border-[1.5px] border-line-strong bg-surface px-3 py-1.5 font-ink text-[1.3125rem]/[1.3] font-semibold aria-invalid:border-problem" />
        <div className="mt-3 flex flex-wrap items-center gap-x-1">
          <Button ref={button} kind={same ? 'plain' : 'ink'} onClick={() => { if (sure) (same ? rub : write)(); }} className="min-w-50"
            alt={{ label: 'Back to pencil', on: same, icon: 'pencil' }}>
            <Icon name="nib" />{inInk && !same ? 'Update my page' : 'Write it in my book'}
          </Button>
          {inInk && !same && <Button kind="quiet" onClick={() => { if (sure) { rub(); button.current?.focus(); } }}>Back to pencil</Button>}
          {empty && <p id={`${id}-error`} role="alert" className="flex-1 basis-24 pl-2 leading-tight font-semibold text-problem">Write a few words first.</p>}
          {full && !same && <p role="status" className="flex-1 basis-24 pl-2 leading-tight font-semibold">This page is full.</p>}
        </div>
      </div>
    </>
  );
}

/** A page that our team has checked, as the AI wrote it or with other words. */
export function CheckedLine({ page }: { page: SamplePage }) {
  const changed = page.task === 'changed';
  return (
    <>
      <PageLine line={{ kind: 'pencil', text: page.text, by: changed ? 'teacher' : 'iris' }} checked size="page" label={changed ? SAMPLE_LABEL.changed : <DraftLabel />} />
      {changed && <p className="mt-3 text-[1.0625rem]/snug text-soft">AI draft: {page.irisText}</p>}
      <div className="mt-auto pt-3"><Disclaimer /></div>
    </>
  );
}

/** Two readings of one page. The visitor watches the clip and picks one. */
export function ChosenLine({ page }: { page: SamplePage }) {
  const [picked, setPicked] = useState<string | null>(null);
  const marked = markOther(page.irisText, page.irisAgain ?? '');
  const readings = [[page.irisText, marked.first], [page.irisAgain ?? '', marked.second]] as const;
  return (
    <>
      <fieldset>
        <legend className="mb-2.5 text-[1.0625rem]/snug font-semibold">IRIS 5 read this page twice. Which one did the signer sign?</legend>
        <div className="grid gap-2">
          {readings.map(([text, parts]) => (
            <Button key={text} aria-pressed={picked === text} onClick={() => setPicked(text)} className="w-full justify-start! gap-3! px-3! text-left text-[1.1875rem]/snug! font-normal!">
              <Icon name={picked === text ? 'check' : 'ring'} className="size-4" /><span className="min-w-0"><Marked parts={parts} /></span>
            </Button>
          ))}
        </div>
      </fieldset>
      <p role="status" className="mt-3 min-h-[2lh] text-[1.0625rem]/snug font-semibold">{picked && page.known}</p>
      <div className="mt-auto"><Disclaimer /></div>
    </>
  );
}

/** A page in ink. The English that it began with can be opened under it. */
export function InkLine({ ink, text, label }: { ink: string; text: string; label: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageLine line={{ kind: 'ink', text: ink }} checked size="page" label={label} />
      <div className="mt-auto pt-3">
        <div id={id} hidden={!open} className="mb-1 space-y-2">
          <PageLine line={pencil(text)} checked size="list" label={<DraftLabel />} />
          <Disclaimer />
        </div>
        <Button kind="quiet" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="-ml-2">{open ? 'Hide' : 'Show'} the checked English</Button>
      </div>
    </>
  );
}

/** The last page. It says where the story and every word come from. */
export function HowMade() {
  const { models, date, jobs } = SAMPLE_RUN;
  return (
    <div className="space-y-2 text-base/snug">
      <h2 className="text-xl">How this book was made</h2>
      <p>We wrote this story in English and Sign-Speak&apos;s avatar signed it. In the app, a person signs first.</p>
      <p>Example story. Written and checked by our team.</p>
      <ButtonLink kind="quiet" href="/sample" className="-ml-2">{SAMPLE.action}<Icon name="right" className="size-4" /></ButtonLink>
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-sm/snug text-soft">
        <dt className="font-semibold">First reading</dt><dd>{models.final}, live, /v1/realtime/calls</dd>
        {models.second && <><dt className="font-semibold">Second reading</dt><dd>{models.second}, /v1/sign/translations</dd></>}
        <dt className="font-semibold">Date</dt><dd>{runDate(date)}</dd>
        {jobs[0] && <><dt className="font-semibold">Job</dt><dd className="break-all">{jobs[0]}</dd></>}
      </dl>
    </div>
  );
}

'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnswerButtons } from '@/components/AnswerButtons';
import { ClipButton, ClipRow } from '@/components/ClipButton';
import { ClipStage, StageLayout, StageNotice } from '@/components/ClipStage';
import { Disclaimer } from '@/components/Disclaimer';
import { PageLine } from '@/components/PageLine';
import { SaveStatus } from '@/components/SaveStatus';
import { NextStep, StepBar } from '@/components/StepBar';
import { Mark } from '@/components/look/Mark';
import { Sheet } from '@/components/look/Sheet';
import { BookHome, TopBar } from '@/components/look/TopBar';
import { Button, ButtonLink, type ButtonKind } from '@/components/ui/Button';
import { TextBox, TextField, Tick } from '@/components/ui/Field';
import { Icon, ICONS } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Screen, type Desk } from '@/components/ui/Screen';
import { useLateConfirm } from '@/components/ui/useLateConfirm';
import { useClipPlayer } from '@/components/useClipPlayer';
import type { Line } from '@/lib/book/line';
import type { StepId } from '@/lib/book/steps';
import type { Book, Page, StudentAnswer } from '@/lib/book/types';
import { clipOf } from '@/lib/clip';

/** MOCKED: every sentence here is made up. None of them came from IRIS 5 or from a person. */
const BOOK: Book = {
  id: 'look', title: 'MOCKED: My Grandmother’s Garden', source: 'live', status: 'draft', createdAt: 1, videoId: 'look',
  authorNickname: 'Maya', recordingMime: 'video/webm', durationMs: 2_000, models: { final: 'iris.5.view' },
};
const DRAFT = 'On Saturday, I visited my grandmother.';
const page = (i: number, more: Partial<Page> = {}): Page => ({
  id: `look-${i}`, bookId: 'look', order: i, startMs: i * 600, endMs: (i + 1) * 600, irisText: DRAFT, approvedText: DRAFT, approved: false, segmentIds: [], ...more,
});
const YES: Partial<Page> = { authorCheck: 'yes', authorSaw: DRAFT };
const FRESH = [page(0), page(1), page(2)];
const HALF = [page(0, { ...YES, approved: true }), page(1, { ...YES, approved: true }), page(2, YES)];

const FORTY = 'We picked red tomatoes and green beans in the garden behind the old house, and then we washed them, cut them, and cooked them all afternoon, because my brother wanted to bring a big pot of soup to his friends that evening.';
const TRIES: Record<string, { pencil: string; ink: string }> = {
  'one word': { pencil: 'Hello.', ink: 'Hi!' },
  'one sentence': { pencil: DRAFT, ink: 'On Saturday I went to see my grandma.' },
  'forty words': { pencil: FORTY, ink: FORTY.replace('We picked', 'My grandma and I picked') },
};

const HERE: Record<Desk, { step: StepId; title: string; lead: string; next: StepId | 'read'; left: string }> = {
  student: { step: 'write', title: 'Write it in your own words', lead: 'Watch your signing. Then write this page your way.', next: 'share', left: '1 of 3 pages is in ink.' },
  teacher: { step: 'review', title: 'Teacher review', lead: 'You are checking the English, not the signing.', next: 'write', left: '1 page is not approved yet.' },
  family: { step: 'share', title: 'Share with family', lead: 'Your family opens the book with a link.', next: 'read', left: '' },
};

/** Two seconds of moving shapes, recorded from a canvas. `null` when this browser cannot record. */
function useShapes(given?: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (given || typeof MediaRecorder === 'undefined') return;
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const g = canvas.getContext('2d')!;
    const draw = setInterval(() => {
      const t = performance.now() / 300;
      g.fillStyle = '#8f8f8b';
      g.fillRect(0, 0, 640, 480);
      g.fillStyle = '#26272a';
      g.fillRect(230, 250, 180, 230);
      for (const [x, y, r] of [[320, 170, 62], [230 + 40 * Math.sin(t), 300 + 50 * Math.cos(t), 30], [410 - 40 * Math.sin(t), 300 + 50 * Math.cos(t), 30]]) {
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      }
    }, 40);
    const recorder = new MediaRecorder(canvas.captureStream(25));
    let made: string | null = null;
    recorder.ondataavailable = ({ data }) => { made = URL.createObjectURL(data); setUrl(made); };
    recorder.start();
    const end = setTimeout(() => { clearInterval(draw); recorder.stop(); }, 2_000);
    return () => {
      clearInterval(draw);
      clearTimeout(end);
      recorder.ondataavailable = null;
      if (made) URL.revokeObjectURL(made);
    };
  }, [given]);
  return given ?? url;
}

/** The one press that the entry is about, there and back. The buttons stand at the foot of the leaf, so nothing moves. */
function Writing({ name, start }: { name: string; start?: 'ink' }) {
  const { pencil, ink } = TRIES[name];
  const [text, setText] = useState(ink);
  const [page, setPage] = useState<string | null>(start ? ink : null);
  const [from, setFrom] = useState<Line>();
  const button = useRef<HTMLButtonElement>(null);
  const isBack = page !== null && page === text;
  const inkReady = useLateConfirm(!isBack);
  const backReady = useLateConfirm(isBack);
  const lineOf = (words: string | null): Line => (words === null ? { kind: 'pencil', text: pencil, by: 'iris' } : { kind: 'ink', text: words });
  const put = (words: string | null) => { setFrom(lineOf(page)); setPage(words); };
  return (
    <Sheet data-try={name} className="flex flex-col gap-3">
      <PageLine line={lineOf(page)} name="Maya" checked size="page" swap={from && { from, pen: button }} />
      <div className={page === null ? undefined : 'invisible'}><Disclaimer /></div>
      <div className="mt-auto space-y-3 pt-3">
        <TextBox label={`Write this page in English (${name})`} rows={name === 'forty words' ? 4 : 1} value={text} onChange={(e) => setText(e.target.value)}
          className="field-sizing-content resize-none font-ink text-[1.3125rem]/snug font-semibold" />
        <div className="flex flex-wrap gap-2">
          <Button ref={button} kind={isBack ? 'plain' : 'ink'} alt={[
            { label: 'Update my page', icon: 'nib', on: page !== null && !isBack },
            { label: 'Back to pencil', icon: 'pencil', on: isBack },
          ]}
            onClick={() => { if (isBack ? backReady : inkReady) put(isBack ? null : text); }}>
            <Icon name="nib" />Write it in my book
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="border-b-[1.5px] pb-1 text-xl">{title}</h2>
      {children}
    </section>
  );
}

/** As a pointer or a finger would make them, but standing still. */
const HELD: Record<ButtonKind, { over: string; pressed: string }> = {
  main: { over: 'bg-accent-over!', pressed: 'bg-accent-strong!' },
  ink: { over: 'bg-ink-over!', pressed: 'bg-ink-press!' },
  plain: { over: 'bg-wash!', pressed: 'bg-stone!' },
  quiet: { over: 'bg-ink/6!', pressed: 'bg-ink/16!' },
};
const RING = 'outline-3 outline-offset-3 outline-ink shadow-[0_0_0_3px_var(--surface)]';

function Buttons() {
  const [copied, setCopied] = useState(false);
  const [on, setOn] = useState(true);
  return (
    <>
      {(Object.keys(HELD) as ButtonKind[]).map((kind) => (
        <div key={kind} className="flex flex-wrap items-center gap-4">
          <Button kind={kind}>{kind === 'ink' && <Icon name="nib" />}At rest</Button>
          <Button kind={kind} className={HELD[kind].over}>Under the pointer</Button>
          <Button kind={kind} className={HELD[kind].pressed}>While pressed</Button>
          <Button kind={kind} className={RING}>With the focus</Button>
          <Button kind={kind} disabled>Off</Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-4">
        <Button alt={{ label: 'Link copied', icon: 'check', on: copied }} onClick={() => setCopied(!copied)}>Copy link</Button>
        <Button aria-pressed={on} onClick={() => setOn(!on)}>{on ? 'Pressed' : 'Not pressed'}</Button>
        <ButtonLink href="#">A link<Icon name="right" /></ButtonLink>
      </div>
    </>
  );
}

export function LookParts({ desk, clip }: { desk: Desk; clip?: string }) {
  const here = HERE[desk];
  const src = useShapes(clip);
  const player = useClipPlayer();
  const broken = useClipPlayer();
  const [answer, setAnswer] = useState<StudentAnswer>();
  const answered = page(0, answer && { authorCheck: answer, authorSaw: DRAFT });
  const answers = <AnswerButtons page={answered} question="Is this what you signed?" onAnswer={setAnswer} />;
  const draft: Line = { kind: 'pencil', text: DRAFT, by: 'iris' };

  return (
    <Screen width="stage" desk={desk}>
      <TopBar home={<BookHome title={BOOK.title} />}>
        <div className="font-normal max-sm:w-24 max-sm:text-right max-sm:text-sm/tight"><SaveStatus saving={false} saveError={null} onRetry={() => {}} /></div>
      </TopBar>
      <StepBar book={BOOK} pages={HALF} here={here.step} />
      <header className="mt-0 flex flex-wrap items-baseline gap-x-5 gap-y-1 pt-3.5 pb-3">
        <h1>{here.title}</h1>
        <p className="text-[1.0625rem]/snug">{here.lead}</p>
      </header>
      <StageLayout stage={<ClipStage player={player} src={src} label="Moving shapes" />}>
        {desk === 'student' ? <Writing name="one sentence" /> : (
          <Sheet className="space-y-4">
            <PageLine line={draft} checked={desk === 'family'} size="page" />
            <Disclaimer />
            {desk === 'teacher' && <Button><Icon name="check" />Approve and next</Button>}
          </Sheet>
        )}
      </StageLayout>
      <div className="mt-0 py-3"><NextStep bookId="look" to={here.next} left={here.left} /></div>

      <div className="mt-16 space-y-16">
        <Part title="The step you are on">
          {(['check', 'review', 'write', 'share', 'read'] as const).map((step, i) => <StepBar key={step} book={BOOK} pages={i % 2 ? HALF : FRESH} here={step} />)}
        </Part>
        <Part title="Pencil and ink">
          <div className="grid gap-5 lg:grid-cols-2">
            {Object.keys(TRIES).filter((name) => desk !== 'student' || name !== 'one sentence').map((name) => <Writing key={name} name={name} />)}
          </div>
          <Sheet className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
            <PageLine line={draft} checked size="list" />
            <PageLine line={{ kind: 'ink', text: TRIES['one sentence'].ink }} name="Maya" checked size="list" />
            <PageLine line={{ ...draft, by: 'teacher' }} checked size="page" />
            <PageLine line={{ kind: 'ink', text: TRIES['one sentence'].ink }} checked size="page" />
            <p className="pencil-loose justify-self-start">Then we made soup for</p>
            <PageLine line={{ kind: 'asl' }} checked size="page" />
          </Sheet>
          <p className="pencil justify-self-start text-pencil-desk"><span>Pencil that stands on the desk</span></p>
        </Part>
        <Part title="Buttons">
          <Buttons />
        </Part>
        <Part title="Answers">
          <Sheet className="space-y-4">{answers}</Sheet>
          <Sheet className="max-w-sm">{answers}</Sheet>
        </Part>
        <Part title="Messages">
          <div className="grid gap-4 lg:grid-cols-2">
            {(['plain', 'good', 'warn', 'problem'] as const).map((tone) => <Notice key={tone} tone={tone}><p>Your story is saved on this device. ({tone})</p></Notice>)}
            <SaveStatus saving saveError={null} onRetry={() => {}} />
            <SaveStatus saving={false} saveError="We could not save this change on this device. Please try again." onRetry={() => {}} />
          </div>
        </Part>
        <Part title="Fields">
          <Sheet className="grid items-start gap-6 lg:grid-cols-2">
            <TextField label="What name goes on the cover?" hint="A nickname is fine." />
            <TextField label="Off" defaultValue="Maya" disabled />
            <TextBox label="Write what you signed" error="Write a few words first." />
            <Tick defaultChecked>This whole line can be pressed.</Tick>
          </Sheet>
        </Part>
        <Part title="The picture">
          <div className="grid items-start gap-5 lg:grid-cols-3">
            <StageNotice>The video for this story is not on this device.</StageNotice>
            <ClipStage player={broken} src="data:video/webm;base64,AAAA" label="A video that cannot be played" />
            <Sheet className="flex flex-wrap items-center gap-4">
              {ICONS.map((name) => <Icon key={name} name={name} className="size-6" />)}
              <Mark />
            </Sheet>
          </div>
          <ol className="space-y-2">
            {FRESH.map((p, i) => <li key={p.id}><ClipRow player={player} clip={clipOf(p, i, p.id)} number={i + 1}>{p.irisText}</ClipRow></li>)}
          </ol>
          <ClipButton player={player} clip={clipOf(page(3), 3, 'look-3')} />
        </Part>
      </div>
    </Screen>
  );
}

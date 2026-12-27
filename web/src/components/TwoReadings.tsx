import { studentCheck } from '@/lib/book/check';
import { choiceOf, differInHeOrShe, markOther, shownReading, type Part } from '@/lib/book/readings';
import type { Page, Reading } from '@/lib/book/types';
import { ANSWER_LABEL, AnswerButtons, Given } from './AnswerButtons';
import { PageLine } from './PageLine';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';

type Props = {
  page: Page; question: string;
  onPick: (reading: Reading) => void; onNeither: () => void; onUnsure: () => void;
};

/** What a screen for the student asks here. A page that was added without words has only one sentence to look at. */
export const pickQuestion = (page: Page) =>
  (page.irisText ? 'Which one did you sign?' : 'IRIS 5 wrote this for your page. Is it what you signed?');

/** The words that differ stand out by weight and by a line, so nobody needs to see a colour. */
export const Marked = ({ parts }: { parts: Part[] }) =>
  parts.map(({ text, other }, i) => (other ? <strong key={i} className="font-bold underline decoration-2 underline-offset-4">{text}</strong> : text));

/** The two sentences IRIS 5 wrote for one page. Neither is offered as the better one. */
export function TwoReadings({ page, question, onPick, onNeither, onUnsure }: Props) {
  const choice = choiceOf(page);
  if (!choice) return null;
  if (!choice.first) {
    return (
      <div className="space-y-5">
        <PageLine line={{ kind: 'pencil', text: choice.second, by: 'iris' }} checked={false} size="list" />
        <AnswerButtons page={page} question={question} onAnswer={(a) => (a === 'yes' ? onPick('second') : a === 'no' ? onNeither() : onUnsure())} />
      </div>
    );
  }
  const said = studentCheck(page);
  const picked = said === 'yes' ? shownReading(page) : null;
  const marked = markOther(choice.first, choice.second);
  return (
    <fieldset>
      <legend className="mb-3 text-lg font-semibold">{question}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {(['first', 'second'] as const).map((reading) => (
          <Button key={reading} aria-pressed={picked === reading} onClick={() => onPick(reading)}
            data-size="pick" className="items-start! justify-start! gap-3! rounded-none! px-3.5! pt-2! pb-3! text-left! [--press:0.988]!">
            <span className="flex h-(--row) items-center"><Given on={picked === reading} /></span>
            <span className={`pencil min-w-0 grow wrap-anywhere ${picked === reading ? 'bg-none! text-surface!' : ''}`}>
              <span><Marked parts={marked[reading]} /></span>
            </span>
          </Button>
        ))}
      </div>
      <p className="mt-2 flex items-center gap-2 text-base text-pencil"><Icon name="pencil" className="size-4" />Both are AI drafts.</p>
      {differInHeOrShe(choice.first, choice.second) && (
        <p className="mt-1 text-base">ASL points. English has to say “he” or “she”. Only you know which.</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button aria-pressed={said === 'no'} onClick={onNeither}><Given on={said === 'no'} />Neither</Button>
        <Button aria-pressed={said === 'unsure'} onClick={onUnsure}><Given on={said === 'unsure'} />{ANSWER_LABEL.unsure}</Button>
      </div>
    </fieldset>
  );
}

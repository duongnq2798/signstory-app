import { ANSWER_LABEL } from '@/components/AnswerButtons';
import { pickQuestion } from '@/components/TwoReadings';
import { Icon } from '@/components/ui/Icon';
import { studentCheck } from '@/lib/book/check';
import { alsoWrote } from '@/lib/book/checking';
import { lineLabel } from '@/lib/book/line';
import { mustPick } from '@/lib/book/readings';
import { usedWords } from '@/lib/book/review';
import type { Page } from '@/lib/book/types';

/** The answer of a page in words, or null while it has none. */
export function saidLine(p: Page): string | null {
  const said = studentCheck(p);
  if (p.aslOnly || !said || said === 'again') return null;
  return said === 'yes' && (p.pick === 'first' || p.pick === 'second') ? 'You picked this sentence.' : `You said: ${ANSWER_LABEL[said]}`;
}

const LINK = 'underline decoration-[1.5px] underline-offset-4';

/** A page that is folded away: one line, and a press anywhere on it opens the page. `asking`: no page is open that asks for them. */
export function FoldedLine({ page, number, asking, onOpen }: { page: Page; number: number; asking: boolean; onOpen: () => void }) {
  const said = saidLine(page);
  const also = alsoWrote(page);
  const wrote = said && page.authorCheck === 'no' && usedWords(page) === undefined ? page.authorWords : undefined;
  const asks = asking && !said && mustPick(page) ? pickQuestion(page) : null;
  return (
    <button type="button" onClick={onOpen} className="folded btn flex min-h-12 w-full items-baseline gap-x-3 px-(--in) py-2.5 text-left leading-6 [--press:1]!">
      <span className="w-5 shrink-0 font-semibold tabular-nums"><span className="sr-only">Page </span>{number}</span>
      <span className="flex min-w-0 grow flex-wrap items-baseline justify-between gap-x-5 gap-y-0.5">
        <span className="wrap-anywhere text-pencil">{page.aslOnly ? lineLabel({ kind: 'asl' }, { checked: false }) : page.approvedText}</span>
        {(said || asks || page.aslOnly) && (
          <span className="flex items-baseline gap-x-1.5 max-sm:w-full">
            {said && <><Icon name="check" className="drawn size-4 self-center" /><span>{said}</span></>}
            {asks && <span className={`font-semibold ${LINK}`}>{asks}</span>}
            {!asks && <span className={`ml-2.5 font-semibold max-sm:ml-auto ${LINK}`}>Change</span>}
          </span>
        )}
        {wrote && <span className="w-full wrap-anywhere">You wrote: {wrote}</span>}
        {also && <span className="w-full wrap-anywhere text-pencil">IRIS 5 also wrote: {also}</span>}
      </span>
    </button>
  );
}

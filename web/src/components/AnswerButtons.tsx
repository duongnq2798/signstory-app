import { studentCheck } from '@/lib/book/check';
import type { Page, StudentAnswer } from '@/lib/book/types';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';

export const ANSWER_LABEL: Record<StudentAnswer, string> = {
  yes: 'Yes, I signed that',
  no: 'Not quite',
  unsure: "I'm not sure",
};

const ANSWERS = Object.keys(ANSWER_LABEL) as StudentAnswer[];

/** The check mark of the given answer takes the place of an empty ring, so an answer never changes the size of a button. */
export const Given = ({ on }: { on: boolean }) => <Icon name={on ? 'check' : 'ring'} className={`size-4 ${on ? '' : 'text-line-strong'}`} />;

/** Is this English what the student signed? Three answers of the same weight: none of them is the right one. */
export function AnswerButtons({ page, question, onAnswer }: { page: Page; question: string; onAnswer: (answer: StudentAnswer) => void }) {
  const given = studentCheck(page);
  return (
    <fieldset className="@container">
      <legend className="mb-2 text-lg max-sm:mb-1.5 max-sm:leading-6 font-semibold">{question}</legend>
      <div className="grid grid-cols-3 gap-2">
        {ANSWERS.map((a) => (
          <Button key={a} aria-pressed={given === a} onClick={() => onAnswer(a)} className="leading-tight @max-xl:flex-col @max-xl:gap-0.5! @max-xl:px-1! @max-xl:py-1.5! @xl:pl-0! @xl:pr-6!">
            <Given on={given === a} />
            {ANSWER_LABEL[a]}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

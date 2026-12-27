import { Fragment } from 'react';
import type { Token } from '@/lib/book/compareDiff';
import { Icon } from './ui/Icon';

/** Words of one kind that stand side by side are one stroke of the marker. */
function strokes(tokens: Token[]): Token[] {
  return tokens.reduce<Token[]>((all, t) => {
    const last = all.at(-1);
    return last?.kind === t.kind ? [...all.slice(0, -1), { kind: t.kind, text: `${last.text} ${t.text}` }] : [...all, t];
  }, []);
}

function Sentence({ voice, title, tokens }: { voice: 'ink' | 'pencil'; title: string; tokens: Token[] }) {
  const words = strokes(tokens).map((t, k) => (
    <Fragment key={k}>
      {k > 0 && ' '}
      {t.kind === 'shared' ? <mark>{t.text}<span className="sr-only"> (in both)</span></mark> : t.text}
    </Fragment>
  ));
  return (
    <section aria-label={title} className="space-y-1.5">
      <h2 className="flex items-center gap-1.5 text-base font-semibold tracking-normal text-soft">
        <Icon name={voice === 'ink' ? 'nib' : 'pencil'} className="size-4" />{title}
      </h2>
      <p className={`${voice} wrap-anywhere`}>{voice === 'pencil' ? <span>{words}</span> : words}</p>
    </section>
  );
}

/** The student's sentence and the checked English, each in its own voice. Words that stand in both have a marker behind them. */
export function CompareView({ mine, checked }: { mine: Token[]; checked: Token[] }) {
  return (
    <div data-size="compare" className="space-y-4">
      <Sentence voice="ink" title="What you wrote" tokens={mine} />
      <Sentence voice="pencil" title="The checked English" tokens={checked} />
      <p className="text-soft">Highlighted words are in both. The rest is your own choice, not a mistake.</p>
    </div>
  );
}

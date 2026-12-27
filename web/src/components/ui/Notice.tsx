import type { ComponentProps } from 'react';
import { Icon, type IconName } from './Icon';

export type NoticeTone = 'plain' | 'good' | 'warn' | 'problem';

const LOOK: Record<NoticeTone, { edge: string; icon?: IconName; colour?: string }> = {
  plain: { edge: 'border-line-strong' },
  good: { edge: 'border-good', icon: 'check', colour: 'text-good' },
  warn: { edge: 'border-warn', icon: 'warn', colour: 'text-warn' },
  problem: { edge: 'border-problem', icon: 'warn', colour: 'text-problem' },
};

/** A white sheet for one message. The words carry the meaning, the icon and the edge only support them. The caller gives the role. */
export function Notice({ tone = 'plain', className = '', children, ...rest }: ComponentProps<'div'> & { tone?: NoticeTone }) {
  const { edge, icon, colour } = LOOK[tone];
  return (
    <div className={`flex gap-3 rounded-box border-[1.5px] bg-surface px-4 py-3 ${edge} ${className}`.trim()} {...rest}>
      {icon && <Icon name={icon} className={`mt-0.5 size-5 ${colour}`} />}
      <div className="min-w-0 grow space-y-3">{children}</div>
    </div>
  );
}

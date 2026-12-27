import type { ReactNode, RefObject } from 'react';
import { lineLabel, type Line } from '@/lib/book/line';
import { PencilToInk } from './look/PencilToInk';
import { Icon } from './ui/Icon';

/**
 * The English of one page, in pencil or in ink, under a label that says who wrote it.
 * When `line` changes while `swap` says what stood here before, the page shows the change: the old line is rubbed out and the
 * pen writes the new one. `pen` is the button that was pressed, so the pen can come from it. Another page needs another `key`.
 * `label` is for the sample book, where our team took every part.
 */
export function PageLine({ line, name, checked, size, swap, label = lineLabel(line, { name, checked }) }: {
  line: Line; name?: string; checked: boolean; size: 'page' | 'list'; label?: ReactNode; swap?: { from: Line; pen?: RefObject<HTMLElement | null> };
}) {
  if (line.kind === 'asl') return <p className="text-lg text-soft">{label}</p>;
  return (
    <div data-size={size} className="space-y-1.5">
      <p className="flex items-center gap-1.5 font-semibold text-soft">
        <Icon name={line.kind === 'ink' ? 'nib' : 'pencil'} className="size-4" />
        {label}
      </p>
      <PencilToInk line={line} from={swap?.from.kind === 'asl' ? undefined : swap?.from} pen={swap?.pen} />
    </div>
  );
}

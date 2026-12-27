import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';

/** At both ends a button stays and does nothing, so the others keep their place and the focus is never lost. */
export function Pager({ at, count, onGo }: { at: number; count: number; onGo: (index: number) => void }) {
  const turn = (to: number) => ({
    'aria-disabled': to < 0 || to >= count || undefined,
    onClick: () => { if (to >= 0 && to < count) onGo(to); },
    className: 'aria-disabled:cursor-default aria-disabled:opacity-45 max-sm:px-2!',
  });
  return (
    <nav aria-label="Pages" className="flex items-center gap-x-4 max-sm:w-full max-sm:justify-between max-sm:gap-x-2">
      <Button {...turn(at - 1)}><Icon name="left" className="size-5 max-sm:hidden" />Previous page</Button>
      <p role="status" className="shrink-0 tabular-nums">{`Page ${at + 1} of ${count}`}</p>
      <Button {...turn(at + 1)}>Next page<Icon name="right" className="size-5 max-sm:hidden" /></Button>
    </nav>
  );
}

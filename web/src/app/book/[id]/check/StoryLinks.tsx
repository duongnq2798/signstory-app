import { SampleLabel } from '@/components/SampleLabel';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type { ClipPlayer } from '@/components/useClipPlayer';
import type { Book } from '@/lib/book/types';
import { signedFrom } from '@/lib/capture/recordedMp4';
import { storyFrom } from '@/lib/clip';

/** On a phone it stands beside the heading, because the first question needs the room under the picture. */
export const PlayStory = ({ book, player, className }: { book: Book; player: ClipPlayer; className?: string }) => (
  <Button kind="quiet" className={className} onClick={() => player.play(storyFrom(signedFrom(book)))}><Icon name="play" className="size-4" />Play my story</Button>
);

/** This book stays in the library when they sign again. A book without AI goes back to where no video leaves the device. */
export function SignAgain({ book }: { book: Book }) {
  return book.source === 'live' && <ButtonLink kind="quiet" href={book.noAi ? '/record' : book.sample ? '/sample' : '/sign'}>Sign it again</ButtonLink>;
}

export function StoryLinks({ book, player }: { book: Book; player: ClipPlayer }) {
  return (
    <div className="-mx-2 -my-2 flex flex-wrap items-center gap-x-3">
      <PlayStory book={book} player={player} />
      <SignAgain book={book} />
      <div className="px-2 empty:hidden"><SampleLabel book={book} /></div>
    </div>
  );
}

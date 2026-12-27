'use client';
import { BookReader } from '@/components/BookReader';
import { BookScreen } from '@/components/BookScreen';
import { SharePanel } from '@/components/SharePanel';
import { shareState, type ShareState } from '@/lib/share/shareState';

const BEFORE = 'This is what your family will see. Nothing is online yet.';
const LEAD: Record<ShareState['kind'], string> = {
  empty: 'Nothing is online yet.', unapproved: BEFORE, ready: BEFORE, live: 'This is what your family sees.',
};

/** The student and the teacher see what the family will see, and then it goes online. */
export default function SharePage() {
  return (
    <BookScreen here="share" title="Share with family" stage="none"
      lead={({ book, pages }) => LEAD[shareState(book, pages).kind]}>
      {({ book, pages, videoUrl, change, reread }) => {
        const state = shareState(book, pages);
        const { shown, kind } = state;
        return (
          <div className="share">
            {shown.pages.length > 0 && (
              <div className="share-book">
                <BookReader book={shown} videoUrl={videoUrl} mode="preview" endsAt={kind === 'live' ? state.share.expiresAt : undefined}
                  checked={kind === 'unapproved' ? (i) => !book.sample && pages[i].approved : undefined} />
              </div>
            )}
            <SharePanel state={state} book={book} pages={pages} videoUrl={videoUrl} change={change} reread={reread} />
          </div>
        );
      }}
    </BookScreen>
  );
}

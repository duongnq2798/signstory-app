import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { BookReader } from '@/components/BookReader';
import { TopBar } from '@/components/look/TopBar';
import { buttonClass } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { clientKeyFromHeaders } from '@/lib/server/clientKey';
import { LIMITS } from '@/lib/server/limits';
import { createRateLimiter } from '@/lib/server/rateLimit';
import { readShare } from '@/lib/share/shareStore';

export const dynamic = 'force-dynamic';
const title = 'A SignStory book';
const description = 'Made with SignStory, a book you sign and write.';
/** The same for every book. The title and the name on a book are for the family, not for the preview of a link. */
export const metadata: Metadata = { title, description, openGraph: { title, description }, robots: { index: false, follow: false } };

/** Every view of a well-formed id costs Blob operations, so views are limited per IP like the API routes. */
const limiter = createRateLimiter({ limit: LIMITS.familyPerIp, windowMs: 60 * 60_000 });

/** Outside the component: the render-purity lint rule rejects Date.now() in a component body. */
const load = (id: string) => readShare(id, Date.now());

/** For a failed read, and for a spent limit, which says how long it lasts. It must never suggest that the teacher stopped sharing the book. */
function TryAgain({ id, waitS }: { id: string; waitS?: number }) {
  const minutes = Math.ceil((waitS ?? 0) / 60);
  return (
    <Screen>
      <TopBar />
      <h1>We could not load this book</h1>
      {waitS !== undefined && <p className="text-lg">Too many books were opened from this network.</p>}
      <p className="text-lg">Please try again in {minutes > 1 ? `${minutes} minutes` : 'a minute'}.</p>
      {waitS === undefined && <p><a href={`/s/${id}`} className={buttonClass('main')}>Try again</a></p>}
    </Screen>
  );
}

export default async function SharedBookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const limit = limiter.check(clientKeyFromHeaders(await headers()));
  if (!limit.ok) {
    console.error('[share] page error', { route: 's/[id]', code: 'rate_limited' });
    return <TryAgain id={id} waitS={limit.retryAfterS} />;
  }
  let share: Awaited<ReturnType<typeof load>>;
  try {
    share = await load(id);
  } catch {
    console.error('[share] page error', { route: 's/[id]', code: 'share_read_failed' });
    return <TryAgain id={id} />;
  }
  if (!share) {
    return (
      <Screen>
        <TopBar />
        <h1>This book is no longer shared.</h1>
        <p className="text-lg">Ask the person who sent it for a new link.</p>
      </Screen>
    );
  }
  const { meta, book, videoUrl } = share;
  return (
    <Screen width="stage" desk="family">
      <header data-bar className="flex min-h-13 items-center">
        <h1 className="family-title line-clamp-2 font-book text-[1.375rem] leading-tight font-semibold wrap-anywhere">{book.title}</h1>
      </header>
      <BookReader book={book} videoUrl={videoUrl} mode="family" endsAt={meta.expiresAt} />
      <footer className="flex flex-wrap justify-center gap-x-6 text-center text-sm">
        <Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-4">Made with SignStory, a book you sign and write.</Link>
        <Link href="/about" className="inline-flex min-h-11 min-w-11 items-center justify-center underline underline-offset-4">About</Link>
      </footer>
    </Screen>
  );
}

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Write it in your own words' };

/** Only for the title: the page itself runs in the browser. */
export default function Layout({ children }: LayoutProps<'/book/[id]/write'>) {
  return children;
}

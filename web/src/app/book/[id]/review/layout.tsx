import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Teacher review' };

/** Only for the title: the page itself runs in the browser. */
export default function Layout({ children }: LayoutProps<'/book/[id]/review'>) {
  return children;
}

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Share with family' };

/** Only for the title: the page itself runs in the browser. */
export default function Layout({ children }: LayoutProps<'/book/[id]/share'>) {
  return children;
}

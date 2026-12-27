import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Check your story' };

/** Only for the title: the page itself runs in the browser. */
export default function Layout({ children }: LayoutProps<'/book/[id]/check'>) {
  return children;
}

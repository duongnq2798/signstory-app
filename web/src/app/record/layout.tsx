import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Make a book without AI' };

/** Only for the title: the page itself runs in the browser. */
export default function RecordLayout({ children }: LayoutProps<'/record'>) {
  return children;
}

import type { Metadata } from 'next';
import { BookSteps } from '@/components/BookSteps';

export const metadata: Metadata = { title: { default: 'Read the book', template: '%s · SignStory' } };

export default function BookLayout({ children }: LayoutProps<'/book/[id]'>) {
  return <BookSteps>{children}</BookSteps>;
}

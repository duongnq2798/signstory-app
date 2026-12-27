'use client';
import { useParams, usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { stepOfPath } from '@/lib/book/framePath';
import { BookFrame } from './BookFrame';

/** Stays while the steps of a book change below it. Another book gets a frame of its own. */
export function BookSteps({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const here = stepOfPath(usePathname());
  return here ? <BookFrame key={id} id={id} here={here}>{children}</BookFrame> : children;
}

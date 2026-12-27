'use client';
import { useSyncExternalStore } from 'react';
import { formatShareDate } from '@/lib/share/shareDate';

/** Nothing to subscribe to: a time zone does not change while the page is open. */
const subscribe = () => () => {};

/**
 * The last day of a link. The server cannot know the reader's time zone, so its HTML leaves the line out instead of showing a day
 * that may be wrong. The line keeps its height, and the first browser render matches the server HTML.
 */
export function SharedUntil({ expiresAt, before, className = '' }: { expiresAt: number; before: string; className?: string }) {
  const date = useSyncExternalStore(subscribe, () => formatShareDate(expiresAt), () => null);
  return <p className={`min-h-[1lh] ${className}`.trim()}>{date && `${before} ${date}.`}</p>;
}

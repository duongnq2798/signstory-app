import { useSyncExternalStore } from 'react';
import { DRAFT_KEY } from './earlyWords';

/** The sentence that a visitor writes in the sample book. It stays in this browser, apart from the real books. */
const KEY = 'signstory-sample-line';
export const MAX_LINE_CHARS = 160;

/** Holds the sentence in a browser that blocks storage. It is undefined until this page has written one. */
let written: string | null | undefined;
let typed: string | null | undefined;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

export const tidyLine = (text: string) => text.trim().replace(/\s+/g, ' ').slice(0, MAX_LINE_CHARS);

export function readLine(): string | null {
  if (written !== undefined) return written;
  try {
    return tidyLine(localStorage.getItem(KEY) ?? '') || null;
  } catch {
    return null;
  }
}

function keep(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Blocked storage: the sentence stays until the page is reloaded.
  }
}

/** null takes it out of the book. */
export function writeLine(line: string | null): void {
  written = line === null ? null : tidyLine(line) || null;
  keep(KEY, written);
  tell();
}

/** The words in the field, saved with every key, so that a page turn or a reload does not lose them. An empty field is not kept over a reload. */
export function readDraft(): string | null {
  if (typed !== undefined) return typed;
  try {
    return typed = localStorage.getItem(DRAFT_KEY)?.slice(0, MAX_LINE_CHARS) || null;
  } catch {
    return null;
  }
}

export function writeDraft(text: string | null): void {
  typed = text;
  keep(DRAFT_KEY, text);
  tell();
}

/** Takes everything that the visitor wrote out of this browser. */
export function forgetVisitor(): void {
  writeDraft(null);
  writeLine(null);
}

function subscribe(listener: () => void) {
  /** Another tab has written or deleted it. */
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    written = undefined;
    listener();
  };
  listeners.add(listener);
  addEventListener('storage', onStorage);
  return () => { listeners.delete(listener); removeEventListener('storage', onStorage); };
}

/** null on the server and in the first client render, so both draw the same page. */
export const useVisitorLine = (): string | null => useSyncExternalStore(subscribe, readLine, () => null);
export const useVisitorDraft = (): string | null => useSyncExternalStore(subscribe, readDraft, () => null);

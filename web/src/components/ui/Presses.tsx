'use client';
import { useEffect } from 'react';

/** Without a listener for touches, Safari on an iPhone shows no `:active`. */
const touched = () => {};

/** A key that is held down presses once, and not thirty times a second. */
const pressOnce = (e: KeyboardEvent) => {
  if (e.repeat && e.key === 'Enter' && (e.target as Element).closest('button, a, summary')) e.preventDefault();
};

/** What is true for every press in the app. It draws nothing. */
export function Presses() {
  useEffect(() => {
    document.addEventListener('touchstart', touched, { passive: true });
    document.addEventListener('keydown', pressOnce);
    return () => {
      document.removeEventListener('touchstart', touched);
      document.removeEventListener('keydown', pressOnce);
    };
  }, []);
  return null;
}

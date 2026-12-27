'use client';
import { Component, type ReactNode } from 'react';

type Props = { when: unknown; children: ReactNode };

/** What the person looks at or is about to press: the open page, or else the way on. */
const held = () => document.querySelector('[data-check] .strip-page:has(> [data-open]), [data-next] a')?.getBoundingClientRect().top;

/**
 * When `when` changes, the lines above get longer (the second reading has come), and the window scrolls by as much, so nothing
 * moves under the finger. Only a class can measure the page before React changes it.
 */
export class KeepPlace extends Component<Props> {
  getSnapshotBeforeUpdate(before: Props) {
    return before.when === this.props.when ? null : held() ?? null;
  }

  componentDidUpdate(_before: Props, _state: unknown, top: number | null) {
    const now = top === null ? undefined : held();
    if (top !== null && now !== undefined && now !== top) scrollBy({ top: now - top, behavior: 'instant' });
  }

  render() {
    return this.props.children;
  }
}

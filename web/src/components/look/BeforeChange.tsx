import { Component, type ReactNode } from 'react';

/** Calls `run` right before React changes what stands below it, when `of` is another one. Only a class can ask for this moment. */
export class BeforeChange extends Component<{ of: string; run: () => void; children: ReactNode }> {
  getSnapshotBeforeUpdate(before: { of: string }) {
    if (before.of !== this.props.of) this.props.run();
    return null;
  }

  componentDidUpdate() {} // React wants it beside getSnapshotBeforeUpdate.

  render() {
    return this.props.children;
  }
}

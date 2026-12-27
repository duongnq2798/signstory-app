/**
 * `AbortSignal.any` for browsers that do not have it (Safari before 17.4). The result aborts as soon as one input
 * does, with that input's reason. Pair a long-lived signal with an `AbortSignal.timeout`: settling is what removes
 * the listeners.
 */
export function anySignal(...signals: (AbortSignal | undefined)[]): AbortSignal {
  const inputs = signals.filter((s) => s !== undefined);
  const controller = new AbortController();
  const settle = () => {
    const first = inputs.find((s) => s.aborted);
    if (!first) return;
    for (const s of inputs) s.removeEventListener('abort', settle);
    controller.abort(first.reason);
  };
  settle();
  if (!controller.signal.aborted) for (const s of inputs) s.addEventListener('abort', settle);
  return controller.signal;
}

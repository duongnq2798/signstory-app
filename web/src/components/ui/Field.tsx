'use client';
import { useId, type ComponentProps, type ReactNode } from 'react';

type Text = { label: ReactNode; hint?: ReactNode; error?: ReactNode };

/** Also for a field that cannot stand in a frame of its own. */
export const BOX = 'min-h-11 w-full rounded-box border-[1.5px] border-line-strong bg-surface px-3 py-1.5 text-lg text-ink aria-invalid:border-problem disabled:cursor-not-allowed disabled:opacity-50';

function useField({ hint, error }: Text, givenId?: string) {
  const own = useId();
  const id = givenId ?? own;
  const about = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ');
  return { id, wiring: { id, 'aria-describedby': about || undefined, 'aria-invalid': error ? true : undefined } };
}

function Frame({ id, label, hint, error, children }: Text & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-soft">{hint}</p>}
      {children}
      {error && <p id={`${id}-error`} role="alert" className="font-semibold text-problem">{error}</p>}
    </div>
  );
}

export function TextField({ label, hint, error, className = '', id, ...rest }: ComponentProps<'input'> & Text) {
  const f = useField({ label, hint, error }, id);
  return <Frame id={f.id} label={label} hint={hint} error={error}><input className={`${BOX} ${className}`.trim()} {...rest} {...f.wiring} /></Frame>;
}

export function TextBox({ label, hint, error, className = '', id, rows = 2, ...rest }: ComponentProps<'textarea'> & Text) {
  const f = useField({ label, hint, error }, id);
  return <Frame id={f.id} label={label} hint={hint} error={error}><textarea rows={rows} className={`${BOX} ${className}`.trim()} {...rest} {...f.wiring} /></Frame>;
}

export function Tick({ children, className = '', ...rest }: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-start gap-3 py-2 ${className}`.trim()}>
      <input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-ink" {...rest} />
      <span>{children}</span>
    </label>
  );
}

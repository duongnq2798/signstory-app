'use client';
import { useEffect, useRef, useState } from 'react';
import type { ShareState } from '@/lib/share/shareState';
import { QrCode } from './QrCode';
import { SharedUntil } from './SharedUntil';
import { Button } from './ui/Button';
import { Notice } from './ui/Notice';
import { useLateConfirm } from './ui/useLateConfirm';

const COPIED_MS = 4_000;

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  useEffect(() => {
    if (copied !== 'yes') return;
    const timer = setTimeout(() => setCopied(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url); // there is no clipboard at all on an address without https
      setCopied('yes');
    } catch { setCopied('no'); }
  };
  return (
    <div>
      <Button kind="main" data-focus alt={{ label: 'Link copied', icon: 'check', on: copied === 'yes' }} onClick={copy} className="min-h-13! w-full text-lg sm:max-w-96">Copy link</Button>
      <p role="status" className={copied === 'no' ? 'pt-2 font-semibold' : 'sr-only'}>
        {copied === 'yes' ? 'Link copied' : copied === 'no' ? 'This browser did not copy the link. Mark it and copy it by hand.' : ''}
      </p>
    </div>
  );
}

function StopSharing({ busy, onStop }: { busy: boolean; onStop: () => void }) {
  const [asking, setAsking] = useState(false);
  const sure = useLateConfirm(asking);
  const first = useRef<HTMLButtonElement>(null);
  const safe = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current) (asking ? safe : first).current?.focus();
  }, [asking]);
  const ask = (on: boolean) => { pressed.current = true; setAsking(on); };

  if (!asking) return <Button ref={first} kind="quiet" onClick={() => ask(true)} className="-ml-2">Stop sharing</Button>;
  return (
    <div role="group" aria-label="Stop sharing?" className="space-y-3">
      <p className="font-semibold">Stop sharing? The family link will stop working.</p>
      <div className="flex flex-wrap gap-2">
        <Button ref={safe} disabled={busy} onClick={() => { if (sure) ask(false); }}>Keep sharing</Button>
        <Button aria-busy={busy || undefined} onClick={() => { if (sure) onStop(); }}>Yes, stop sharing</Button>
      </div>
    </div>
  );
}

/** The link, for a message, for a phone, and to end it. */
export function ShareLink({ state: { share, changed }, busy, onStop }: { state: Extract<ShareState, { kind: 'live' }>; busy: boolean; onStop: () => void }) {
  return (
    <>
      {changed && <Notice tone="warn">The book has changed since you shared it. Stop sharing, then share it again.</Notice>}
      <SharedUntil expiresAt={share.expiresAt} before="Your family can open this link until" className="text-lg/snug font-semibold text-balance" />
      <div className="flex items-center gap-4">
        <QrCode value={share.url} label="QR code of the family link" className="-m-1.5 size-36 shrink-0" />
        <a href={share.url} target="_blank" className="inline-flex min-h-11 min-w-0 items-center py-1 leading-snug underline underline-offset-4 wrap-anywhere">{share.url.replace(/^https?:\/\//, '')}</a>
      </div>
      <CopyLink url={share.url} />
      <p>The link shows the book as it was when you shared it. Later edits do not change it.</p>
      <StopSharing busy={busy} onStop={onStop} />
    </>
  );
}

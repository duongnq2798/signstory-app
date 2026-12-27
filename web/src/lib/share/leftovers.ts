import type { ShareInfo } from '../book/types';

/** A link that is online although nobody has it. `askAt`: not before this time, it is being made or taken back right now. */
export type Leftover = Pick<ShareInfo, 'id' | 'revokeToken' | 'expiresAt'> & { askAt: number };

const KEY = 'signstory-unfinished-links';

const isLeftover = (v: unknown): v is Leftover => {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.id === 'string' && typeof o.revokeToken === 'string' && typeof o.expiresAt === 'number' && typeof o.askAt === 'number';
};

/** On this device, so that they outlive the tab. The ones that have ended by themselves are left out. */
export function leftovers(now: number): Leftover[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(isLeftover).filter((l) => l.expiresAt > now) : [];
  } catch {
    return []; // blocked storage: such a link ends after its seven days
  }
}

function write(list: Leftover[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    // Blocked storage.
  }
}

const others = (id: string) => leftovers(Date.now()).filter((l) => l.id !== id);

export function remember({ id, revokeToken, expiresAt }: Omit<Leftover, 'askAt'>, askAt: number): void {
  write([...others(id), { id, revokeToken, expiresAt, askAt }]);
}

export function forget(id: string): void {
  write(others(id));
}

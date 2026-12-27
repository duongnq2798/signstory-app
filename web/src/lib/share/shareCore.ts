import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  MAX_NICKNAME_CHARS,
  MAX_SHARE_PAGES,
  MAX_SHARED_PAGE_CHARS,
  MAX_UPLOAD_MS,
  SHARE_TTL_MS,
  UPLOAD_MIME_TYPES,
} from '../config';
import { MAX_TITLE_CHARS } from '../book/review';
import type { SharedBook, SharedPage } from './sharedBook';

export type { SharedBook, SharedPage };
export type ShareMeta = { createdAt: number; expiresAt: number; revokeHash: string };

export function newShareId(): string {
  return randomBytes(16).toString('base64url');
}

export function newRevokeToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function tokenMatches(token: string, hash: string): boolean {
  if (typeof token !== 'string' || typeof hash !== 'string') return false;
  const a = Buffer.from(hashToken(token), 'utf8');
  const b = Buffer.from(hash, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function isShareId(s: string): boolean {
  return typeof s === 'string' && /^[A-Za-z0-9_-]{22}$/.test(s);
}

export function isExpired(meta: ShareMeta, now: number): boolean {
  return now >= meta.expiresAt;
}

export function newShareMeta(token: string, now: number): ShareMeta {
  return { createdAt: now, expiresAt: now + SHARE_TTL_MS, revokeHash: hashToken(token) };
}

/** Fixed codes, safe to log: they never carry any of the refused text. */
export type SharedBookRefusal =
  | 'not_object'
  | 'bad_title'
  | 'bad_nickname'
  | 'bad_video_type'
  | 'no_pages'
  | 'too_many_pages'
  | 'bad_page'
  | 'empty_page'
  | 'page_too_long'
  | 'bad_times';

type Result = { ok: true; book: SharedBook } | { ok: false; reason: SharedBookRefusal };

const fail = (reason: SharedBookRefusal): Result => ({ ok: false, reason });
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
/** A field that is either `true` or not there. */
const isFlag = (v: unknown): v is true | undefined => v === undefined || v === true;

/** Books shared before pencil and ink have only text and times on a page. They stay valid. */
export function validateSharedBook(input: unknown): Result {
  if (!isObj(input)) return fail('not_object');

  const { title, authorNickname, pages, videoMime, fromMs, checkedByStudent, sample } = input;
  if (!isFlag(checkedByStudent) || !isFlag(sample)) return fail('not_object');
  if (typeof title !== 'string' || title.trim() === '' || title.length > MAX_TITLE_CHARS) {
    return fail('bad_title');
  }

  let nickname: string | undefined;
  if (authorNickname !== undefined && authorNickname !== '') {
    if (typeof authorNickname !== 'string' || authorNickname.length > MAX_NICKNAME_CHARS) {
      return fail('bad_nickname');
    }
    nickname = authorNickname;
  }

  if (typeof videoMime !== 'string') return fail('bad_video_type');
  const mime = videoMime.split(';')[0].trim().toLowerCase();
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(mime)) return fail('bad_video_type');

  const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_UPLOAD_MS;
  if (fromMs !== undefined && !isTime(fromMs)) return fail('bad_times');

  if (!Array.isArray(pages) || pages.length < 1) return fail('no_pages');
  if (pages.length > MAX_SHARE_PAGES) return fail('too_many_pages');
  const out: SharedPage[] = [];
  for (const p of pages) {
    if (!isObj(p)) return fail('bad_page');
    const { text, startMs, endMs, by, hand, ink, asl } = p;
    if (typeof text !== 'string' || !isFlag(hand) || !isFlag(asl)) return fail('bad_page');
    if (by !== undefined && by !== 'student' && by !== 'teacher') return fail('bad_page');
    if (ink !== undefined && (typeof ink !== 'string' || ink.trim() === '')) return fail('bad_page');
    if (text.trim() === '' && !asl) return fail('empty_page');
    if (Math.max(text.length, ink?.length ?? 0) > MAX_SHARED_PAGE_CHARS) return fail('page_too_long');
    if (!isTime(startMs) || !isTime(endMs) || endMs < startMs) return fail('bad_times');
    out.push({ text, startMs, endMs, ...(by && { by }), ...(hand && { hand }), ...(ink && { ink }), ...(asl && { asl }) });
  }

  const book: SharedBook = { title, pages: out, videoMime: mime };
  if (fromMs) book.fromMs = fromMs;
  if (checkedByStudent) book.checkedByStudent = true;
  if (sample) book.sample = true;
  else if (nickname !== undefined) book.authorNickname = nickname; // a sample never has a name
  return { ok: true, book };
}

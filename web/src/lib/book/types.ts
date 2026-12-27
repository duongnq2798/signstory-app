import type { SharedBook } from '../share/sharedBook';

export type SegmentStatus = 'tentative' | 'finalizing' | 'final';
/** Times in ms. For realtime, relative to the utterance start (slr.start); for batch, to the input start. */
export type Segment = { id: string; startMs: number; endMs: number; text: string; status: SegmentStatus };

export type BookSource = 'live' | 'upload';
export type LiveOutcome = 'complete' | 'partial' | 'not_started';
export type BookStatus = 'draft' | 'approved';
/** `book` is what went online. Missing on older links. */
export type ShareInfo = { id: string; url: string; expiresAt: number; revokeToken: string; book?: SharedBook };

export type Book = {
  id: string; title: string; authorNickname?: string; source: BookSource; status: BookStatus;
  createdAt: number; videoId: string; recordingMime: string; durationMs: number;
  models: { final: string; interim?: string }; share?: ShareInfo;
  /** Did live translation run to its end? Missing on older books. */
  live?: LiveOutcome;
  /** Translate the whole video once, as soon as the book opens: live translation gave it no English. */
  wantsBatch?: true;
  /** Read the whole video once more, with the strongest model. Gone as soon as that starts. */
  wantsSecond?: true;
  /** The second reading, exactly as it came back. Its times count from the start of the video. */
  secondReading?: Segment[];
  /** The offset and correction used to cut the pages, so older books can be re-timed. */
  timing?: { offsetMs: number; correctionMs: number };
  /** Made from the sample clip. It is always labelled, and never has a name. */
  sample?: true;
  /** Made without AI: nothing of it was sent, and nothing offers to. */
  noAi?: true;
};

/** Is this English what the student signed? */
export type StudentAnswer = 'yes' | 'no' | 'unsure';

/** IRIS 5 reads a live story twice: while the person signs, and once more as a whole video. */
export type Reading = 'first' | 'second';

export type Page = {
  id: string; bookId: string; order: number; startMs: number; endMs: number;
  irisText: string;        // immutable API output, from the first reading
  approvedText: string;    // the pencil line: equal to irisText until a person changes it
  approved: boolean;
  myEnglish?: string;      // what is in the writing box
  unconfirmed?: boolean;
  segmentIds: string[];    // API "seg_..." ids, for /v1/feedback
  // Missing in older books:
  authorCheck?: StudentAnswer; // what the student said about the wording in authorSaw
  authorSaw?: string;      // the English that was on screen when they answered; an answer without it asks again
  authorWords?: string;    // "Write what I signed"; after a merge, the words of each page on a line of its own
  authorPart?: true;       // after a merge: authorWords says only what was signed on one half of the page
  authorUsed?: string;     // those of them that went into the English; it stays theirs while nothing else stands in it
  inkText?: string;        // the student's own sentence, as it stands in the book
  byHand?: true;           // added by a person; irisText is ''
  aslOnly?: true;          // told in ASL; its English stays stored but is not shown
  irisAgain?: string;      // what the second reading says here, only when its words are different; never changed by a person
  pick?: Reading | 'neither'; // which of the two readings the student signed
};

export type DraftPage = { startMs: number; endMs: number; irisText: string; segmentIds: string[]; unconfirmed?: true };

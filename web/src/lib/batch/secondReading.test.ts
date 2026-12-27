import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./batchClient', async (original) => ({ ...(await original<typeof import('./batchClient')>()), translateFile: vi.fn() }));
import type { Segment } from '../book/types';
import { BatchError, translateFile, type BatchDeps } from './batchClient';
import { dropSecondReading, onSecondReading, secondPhase, startSecondReading, takeSecondReading } from './secondReading';

const translate = vi.mocked(translateFile);
const FOUND: Segment[] = [{ id: 's', startMs: 0, endMs: 900, text: 'A frog jumped.', status: 'final' }];
const file = new Blob(['v'], { type: 'video/mp4' });
const video = async () => file;

type Job = { file: Blob; deps: BatchDeps; done: (segments: Segment[]) => void; fail: (error: Error) => void };
/** Every translation that was asked for, oldest first. The test decides how each one ends. */
let jobs: Job[];
const asked = (n: number) => vi.waitFor(() => expect(jobs).toHaveLength(n));
const phase = (id: string, expected: string) => vi.waitFor(() => expect(secondPhase(id)).toBe(expected));

beforeEach(() => {
  for (const id of ['a', 'b']) dropSecondReading(id); // the readings live in the module, so they outlive a test
  jobs = [];
  translate.mockReset();
  translate.mockImplementation((given, deps = {}) => new Promise((done, fail) => {
    jobs.push({ file: given, deps, done, fail });
    deps.signal?.addEventListener('abort', () => fail(new BatchError('aborted')));
  }));
});

describe('MOCKED: the second reading', () => {
  it('runs once for a book, however often it is started, and gives its result once', async () => {
    expect(secondPhase('a')).toBe('idle');
    startSecondReading('a', video);
    expect(secondPhase('a')).toBe('reading'); // at once, so nothing else starts it again
    startSecondReading('a', video);
    await asked(1);
    startSecondReading('a', video);
    expect(jobs[0].file).toBe(file);
    expect(takeSecondReading('a')).toBeNull();

    jobs[0].done(FOUND);
    await phase('a', 'ready');
    startSecondReading('a', video); // a result that nobody has taken yet is not thrown away
    expect(secondPhase('a')).toBe('ready');
    expect(takeSecondReading('a')).toEqual(FOUND);
    expect(secondPhase('a')).toBe('idle');
    expect(takeSecondReading('a')).toBeNull();
    expect(jobs).toHaveLength(1);
  });
  it('gives an empty result too: it read the video and found no sentence', async () => {
    startSecondReading('a', video);
    await asked(1);
    jobs[0].done([]);
    await phase('a', 'ready');
    expect(takeSecondReading('a')).toEqual([]);
    expect(secondPhase('a')).toBe('idle');
  });
  it('runs for each book by itself', async () => {
    startSecondReading('a', video);
    await asked(1);
    startSecondReading('b', video);
    await asked(2);
    jobs[1].done(FOUND);
    await phase('b', 'ready');
    expect(secondPhase('a')).toBe('reading');
  });
  it('passes on what it was given', async () => {
    const sleep = async () => {};
    const outer = new AbortController();
    startSecondReading('a', video, { sleep, signal: outer.signal });
    await asked(1);
    expect(jobs[0].deps.sleep).toBe(sleep);
    outer.abort();
    expect(jobs[0].deps.signal?.aborted).toBe(true);
    await phase('a', 'failed');
  });

  it('only fails when it is refused, or when the video cannot be read, and can be started again', async () => {
    startSecondReading('a', video);
    await asked(1);
    jobs[0].fail(new BatchError('busy'));
    await phase('a', 'failed');
    expect(takeSecondReading('a')).toBeNull();
    startSecondReading('a', async () => { throw new Error('gone'); });
    expect(secondPhase('a')).toBe('reading');
    await phase('a', 'failed');
    startSecondReading('a', video);
    await asked(2);
  });

  describe('that is dropped', () => {
    it('stops, and is not a failure', async () => {
      startSecondReading('a', video);
      await asked(1);
      dropSecondReading('a');
      expect(jobs[0].deps.signal?.aborted).toBe(true);
      expect(secondPhase('a')).toBe('idle');
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(secondPhase('a')).toBe('idle');
    });
    it('gives no result any more, neither a finished one nor a late one', async () => {
      startSecondReading('a', video);
      await asked(1);
      jobs[0].done(FOUND);
      await phase('a', 'ready');
      dropSecondReading('a');
      expect(takeSecondReading('a')).toBeNull();

      translate.mockImplementation((given, deps = {}) => new Promise((done, fail) => { jobs.push({ file: given, deps, done, fail }); })); // deaf to Stop
      startSecondReading('a', video);
      await asked(2);
      dropSecondReading('a');
      startSecondReading('a', video);
      await asked(3);
      jobs[1].done(FOUND);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(secondPhase('a')).toBe('reading');
    });
    it('is not sent when the video was still being read', async () => {
      let ready: (blob: Blob) => void = () => {};
      startSecondReading('a', () => new Promise((resolve) => { ready = resolve; }));
      dropSecondReading('a');
      ready(file);
      await new Promise((resolve) => setTimeout(resolve, 10));
      for (const job of jobs) expect(job.deps.signal?.aborted).toBe(true); // translateFile sends nothing then
    });
  });

  it('tells its listeners about every step, until they stop listening', async () => {
    const steps: string[] = [];
    const stop = onSecondReading(() => steps.push(secondPhase('a')));
    startSecondReading('a', video);
    await asked(1);
    jobs[0].done(FOUND);
    await phase('a', 'ready');
    takeSecondReading('a');
    expect(steps).toEqual(['reading', 'ready', 'idle']);
    stop();
    startSecondReading('a', video);
    dropSecondReading('a');
    expect(steps).toHaveLength(3);
  });
});

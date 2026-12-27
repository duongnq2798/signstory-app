import { describe, expect, it } from 'vitest';
import { classifyCameraError, isAsking } from './camera';

const named = (name: string) => Object.assign(new Error(name), { name });

describe('classifyCameraError', () => {
  it.each([
    ['NotAllowedError', 'permission_denied'],
    ['SecurityError', 'permission_denied'],
    ['NotFoundError', 'no_camera'],
    ['OverconstrainedError', 'no_camera'],
    ['NotReadableError', 'in_use'],
    ['AbortError', 'in_use'],
    ['InsecureContextError', 'insecure_context'],
    ['Weird', 'unknown'],
  ])('%s -> %s', (name, expected) => {
    expect(classifyCameraError(named(name))).toBe(expected);
  });
  it('handles non-Error values', () => {
    expect(classifyCameraError('x')).toBe('unknown');
    expect(classifyCameraError({ name: 'NotAllowedError' })).toBe('permission_denied');
  });
});

describe('isAsking', () => {
  const says = (state: string) => ({ query: async () => ({ state }) as PermissionStatus });
  it('is true only while the browser waits for an answer', async () => {
    expect(await isAsking(says('prompt'))).toBe(true);
    expect(await isAsking(says('granted'))).toBe(false);
    expect(await isAsking(says('denied'))).toBe(false);
  });
  it('is true in a browser that cannot tell', async () => {
    expect(await isAsking({ query: async () => { throw new TypeError('MOCKED'); } })).toBe(true);
  });
});

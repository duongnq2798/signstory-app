import { describe, expect, it } from 'vitest';
import { hasConsentHeader } from './consent';

const request = (value?: string) =>
  new Request('http://localhost/api/translate', { method: 'POST', headers: value === undefined ? {} : { 'x-signstory-consent': value } });

describe('hasConsentHeader', () => {
  it.each([
    ['no header', undefined, false],
    ['an empty one', '', false],
    ['just a yes', 'true', false],
    ['an older version', '2023-01-01', false],
    ['the header twice', '2024-04-09, 2024-04-09', false],
    ['the current version', '2024-04-09', true],
  ])('%s', (_name, value, expected) => {
    expect(hasConsentHeader(request(value))).toBe(expected);
  });
});

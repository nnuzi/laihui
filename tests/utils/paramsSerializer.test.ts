import { describe, expect, it } from 'vitest';
import { paramsSerializer } from '../../src/utils/paramsSerializer.js';

describe('paramsSerializer', () => {
  it('returns undefined for undefined params', () => {
    expect(paramsSerializer(undefined)).toBeUndefined();
  });

  it('returns string params as-is', () => {
    expect(paramsSerializer('foo=bar')).toBe('foo=bar');
  });

  it('returns string params as-is even with leading ?', () => {
    expect(paramsSerializer('?foo=bar')).toBe('?foo=bar');
    expect(paramsSerializer('?')).toBe('?');
  });

  it('returns URLSearchParams toString', () => {
    const usp = new URLSearchParams({ a: '1', b: '2' });
    expect(paramsSerializer(usp)).toBe('a=1&b=2');
  });

  it('serializes objects as query string', () => {
    expect(paramsSerializer({ foo: 'bar' })).toBe('foo=bar');
    expect(paramsSerializer({ a: '1', b: '2' })).toBe('a=1&b=2');
  });

  it('serializes Iterable as repeated keys', () => {
    expect(
      paramsSerializer([
        ['key', 'a'],
        ['key', 'b'],
      ]),
    ).toBe('key=a&key=b');
  });

  it('returns empty string for empty object', () => {
    expect(paramsSerializer({})).toBe('');
  });

  it('URL-encodes keys and values', () => {
    expect(paramsSerializer({ 'foo bar': 'baz qux' })).toBe('foo+bar=baz+qux');
  });

  it('skips null and undefined values in objects while preserving falsy values', () => {
    expect(paramsSerializer({ a: undefined, b: null, c: 0, d: false, e: '' })).toBe('c=0&d=false&e=');
  });

  it('skips null and undefined values in iterables while preserving falsy values', () => {
    expect(
      paramsSerializer([
        ['a', undefined],
        ['b', null],
        ['c', 0],
        ['d', false],
        ['e', ''],
      ]),
    ).toBe('c=0&d=false&e=');
  });
});

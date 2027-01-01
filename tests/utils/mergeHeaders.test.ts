import { describe, expect, it } from 'vitest';
import { mergeHeaders } from '../../src/utils/mergeHeaders.js';

describe('mergeHeaders', () => {
  it('returns override when base headers are undefined', () => {
    const headers = { Authorization: 'Bearer token' };
    expect(mergeHeaders(headers, undefined)).toBe(headers);
  });

  it('returns base when override headers are undefined', () => {
    const from = { 'X-Base': '1' };
    expect(mergeHeaders(undefined, from)).toBe(from);
  });

  it('merges Headers instances and overrides matching keys case-insensitively', () => {
    const from = new Headers({ 'X-Base': '1', 'Content-Type': 'text/plain' });
    const override = new Headers({ 'content-type': 'application/json', Authorization: 'Bearer token' });

    const merged = mergeHeaders(override, from) as Headers;
    expect(merged.get('X-Base')).toBe('1');
    expect(merged.get('Content-Type')).toBe('application/json');
    expect(merged.get('Authorization')).toBe('Bearer token');
  });

  it('combines multi-value tuple arrays per Fetch Headers semantics', () => {
    const from = { Accept: 'text/html', 'X-Keep': 'yes' };
    const override: [string, string][] = [
      ['Accept', 'application/json'],
      ['Accept', 'text/plain'],
    ];

    const merged = mergeHeaders(override, from) as Headers;
    expect(merged.get('Accept')).toBe('application/json, text/plain');
    expect(merged.get('X-Keep')).toBe('yes');
  });
});

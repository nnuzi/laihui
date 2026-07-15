import { describe, expect, it, vi } from 'vitest';
import { buildRequest } from '../../src/core/request.js';
import type { JsonValue } from '../../src/types/options.js';

describe('buildRequest', () => {
  it('should build a basic request', () => {
    const req = buildRequest({ path: 'https://example.com' });
    expect(req.url).toBe('https://example.com/');
    expect(req.method).toBe('GET');
  });

  it('should resolve relative URL with baseURL', () => {
    const req = buildRequest({ path: '/users', baseURL: 'https://api.example.com' });
    expect(req.url).toBe('https://api.example.com/users');
  });

  it('should set method', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST' });
    expect(req.method).toBe('POST');
  });

  it('should set headers from options', () => {
    const req = buildRequest({
      path: 'https://example.com',
      headers: { Authorization: 'Bearer token', 'X-Custom': 'value' },
    });
    expect(req.headers.get('Authorization')).toBe('Bearer token');
    expect(req.headers.get('X-Custom')).toBe('value');
  });

  it('should set Content-Type for JSON body', () => {
    const req = buildRequest(
      { path: 'https://example.com', method: 'POST', body: { key: 'value' }, json: true },
      JSON.stringify,
    );
    expect(req.headers.get('Content-Type')).toBe('application/json;charset=UTF-8');
  });

  it('should not override Content-Type for FormData', () => {
    const form = new FormData();
    form.append('key', 'value');
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: form, json: false });
    const ct = req.headers.get('Content-Type');
    expect(ct).toBeTruthy();
    expect(ct).toContain('multipart/form-data');
  });

  it('should handle absolute URL without baseURL', () => {
    const req = buildRequest({ path: 'https://other.com/path' });
    expect(req.url).toBe('https://other.com/path');
  });

  it('should set Content-Type for URLSearchParams', () => {
    const params = new URLSearchParams({ key: 'value' });
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: params, json: false });
    const ct = req.headers.get('Content-Type');
    expect(ct).toBeTruthy();
    expect(ct).toContain('application/x-www-form-urlencoded');
  });

  it('should append params without baseURL after query serialization', () => {
    const req = buildRequest({ path: 'https://example.com/api', params: 'foo=bar' });
    expect(req.url).toBe('https://example.com/api?foo=bar');
  });

  it('should append string params as query string', () => {
    const req = buildRequest({ path: 'https://example.com', params: 'foo=bar&baz=qux' });
    expect(req.url).toBe('https://example.com/?foo=bar&baz=qux');
  });

  it('should append URLSearchParams as query string', () => {
    const req = buildRequest({ path: 'https://example.com', params: new URLSearchParams({ key: 'value' }) });
    expect(req.url).toBe('https://example.com/?key=value');
  });

  it('should handle body as a string', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: 'raw string', json: false });
    expect(req.headers.get('Content-Type')).toBe('text/plain;charset=UTF-8');
  });

  it('should JSON-stringify a number body by default', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: 42 }, JSON.stringify);
    expect(req.headers.get('Content-Type')).toBe('application/json;charset=UTF-8');
  });

  it('should handle body as null', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: null });
    expect(req.method).toBe('POST');
  });

  it('should handle body as undefined', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: undefined });
    expect(req.method).toBe('POST');
  });

  it('should merge signal array', () => {
    const a = new AbortController();
    const b = new AbortController();
    const req = buildRequest({ path: 'https://example.com', signal: [a.signal, b.signal] });
    expect(req.signal).toBeTruthy();
    expect(req.signal.aborted).toBe(false);
  });

  it('should use custom stringifyJson', () => {
    const stringifyJson = vi.fn((value: JsonValue) => JSON.stringify(value));
    const _req = buildRequest(
      { path: 'https://example.com', method: 'POST', body: { key: 'value' }, json: true },
      stringifyJson,
    );
    expect(stringifyJson).toHaveBeenCalledWith({ key: 'value' });
  });

  it('should handle params with existing query string', () => {
    const req = buildRequest({ path: 'https://example.com/path?existing=1', params: { added: '2' } });
    expect(req.url).toBe('https://example.com/path?existing=1?added=2');
  });
});

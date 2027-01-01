import { describe, expect, it, vi } from 'vitest';
import { buildRequest } from '../../src/core/request.js';
import type { JsonValue } from '../../src/types/options.js';

describe('buildRequest', () => {
  it('should build a basic request', () => {
    const req = buildRequest({ path: 'https://example.com' }, JSON.stringify);
    expect(req.url).toBe('https://example.com/');
    expect(req.method).toBe('GET');
  });

  it('should resolve relative URL with baseURL', () => {
    const req = buildRequest({ path: '/users', baseURL: 'https://api.example.com' }, JSON.stringify);
    expect(req.url).toBe('https://api.example.com/users');
  });

  it('should override baseURL when path is an absolute or protocol-relative URL', () => {
    expect(buildRequest({ path: 'https://other.com/items', baseURL: 'https://api.example.com' }, JSON.stringify).url).toBe(
      'https://other.com/items',
    );
    expect(buildRequest({ path: 'http://other.com/items', baseURL: 'https://api.example.com' }, JSON.stringify).url).toBe(
      'http://other.com/items',
    );
    expect(buildRequest({ path: '//cdn.other.com/asset.js', baseURL: 'https://api.example.com' }, JSON.stringify).url).toBe(
      'https://cdn.other.com/asset.js',
    );
  });

  it('should normalize slashes between baseURL and relative path', () => {
    expect(buildRequest({ path: '/users', baseURL: 'https://api.example.com/' }, JSON.stringify).url).toBe(
      'https://api.example.com/users',
    );
    expect(buildRequest({ path: 'users', baseURL: 'https://api.example.com' }, JSON.stringify).url).toBe(
      'https://api.example.com/users',
    );
    expect(buildRequest({ path: '?active=1', baseURL: 'https://api.example.com/users' }, JSON.stringify).url).toBe(
      'https://api.example.com/users?active=1',
    );
    expect(buildRequest({ path: '#section', baseURL: 'https://api.example.com/users' }, JSON.stringify).url).toBe(
      'https://api.example.com/users#section',
    );
  });

  it('should set method', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST' }, JSON.stringify);
    expect(req.method).toBe('POST');
  });

  it('should set headers from options', () => {
    const req = buildRequest(
      {
        path: 'https://example.com',
        headers: { Authorization: 'Bearer token', 'X-Custom': 'value' },
      },
      JSON.stringify,
    );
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
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: form, json: false }, JSON.stringify);
    const ct = req.headers.get('Content-Type');
    expect(ct).toBeTruthy();
    expect(ct).toContain('multipart/form-data');
  });

  it('should pass through non-JSON BodyInit values without JSON.stringify when json is omitted', async () => {
    const stringify = vi.fn(JSON.stringify);

    const form = new FormData();
    form.append('name', 'laihui');
    const formReq = buildRequest({ path: 'https://example.com', method: 'POST', body: form }, stringify);
    expect(formReq.headers.get('Content-Type')).toContain('multipart/form-data');

    const usp = new URLSearchParams({ key: 'value' });
    const uspReq = buildRequest({ path: 'https://example.com', method: 'POST', body: usp }, stringify);
    expect(uspReq.headers.get('Content-Type')).toBe('application/x-www-form-urlencoded;charset=UTF-8');
    expect(await uspReq.text()).toBe('key=value');

    const blob = new Blob(['hello'], { type: 'text/custom' });
    const blobReq = buildRequest({ path: 'https://example.com', method: 'POST', body: blob }, stringify);
    expect(blobReq.headers.get('Content-Type')).toBe('text/custom');
    expect(await blobReq.text()).toBe('hello');

    const bytes = new Uint8Array([1, 2, 3]);
    const bytesReq = buildRequest({ path: 'https://example.com', method: 'POST', body: bytes }, stringify);
    expect(bytesReq.headers.get('Content-Type')).toBeNull();
    expect(new Uint8Array(await bytesReq.arrayBuffer())).toEqual(bytes);

    const buffer = new Uint8Array([4, 5, 6]).buffer;
    const bufferReq = buildRequest({ path: 'https://example.com', method: 'POST', body: buffer }, stringify);
    expect(bufferReq.headers.get('Content-Type')).toBeNull();
    expect(new Uint8Array(await bufferReq.arrayBuffer())).toEqual(new Uint8Array([4, 5, 6]));

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('streamed'));
        controller.close();
      },
    });
    const streamReq = buildRequest({ path: 'https://example.com', method: 'POST', body: stream }, stringify);
    expect(streamReq.headers.get('Content-Type')).toBeNull();
    expect(await streamReq.text()).toBe('streamed');

    expect(stringify).not.toHaveBeenCalled();
  });

  it('should handle absolute URL without baseURL', () => {
    const req = buildRequest({ path: 'https://other.com/path' }, JSON.stringify);
    expect(req.url).toBe('https://other.com/path');
  });

  it('should set Content-Type for URLSearchParams', () => {
    const params = new URLSearchParams({ key: 'value' });
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: params, json: false }, JSON.stringify);
    const ct = req.headers.get('Content-Type');
    expect(ct).toBeTruthy();
    expect(ct).toContain('application/x-www-form-urlencoded');
  });

  it('should append params without baseURL after query serialization', () => {
    const req = buildRequest({ path: 'https://example.com/api', params: 'foo=bar' }, JSON.stringify);
    expect(req.url).toBe('https://example.com/api?foo=bar');
  });

  it('should append string params as query string', () => {
    const req = buildRequest({ path: 'https://example.com', params: 'foo=bar&baz=qux' }, JSON.stringify);
    expect(req.url).toBe('https://example.com/?foo=bar&baz=qux');
  });

  it('should ignore empty query string params like "?"', () => {
    const req = buildRequest({ path: 'https://example.com/path', params: '?' }, JSON.stringify);
    expect(req.url).toBe('https://example.com/path');
  });

  it('should append URLSearchParams as query string', () => {
    const req = buildRequest({ path: 'https://example.com', params: new URLSearchParams({ key: 'value' }) }, JSON.stringify);
    expect(req.url).toBe('https://example.com/?key=value');
  });

  it('should handle body as a string', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: 'raw string', json: false }, JSON.stringify);
    expect(req.headers.get('Content-Type')).toBe('text/plain;charset=UTF-8');
  });

  it('should JSON-stringify a number body by default', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: 42 }, JSON.stringify);
    expect(req.headers.get('Content-Type')).toBe('application/json;charset=UTF-8');
  });

  it('should handle body as null', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: null }, JSON.stringify);
    expect(req.method).toBe('POST');
  });

  it('should handle body as undefined', () => {
    const req = buildRequest({ path: 'https://example.com', method: 'POST', body: undefined }, JSON.stringify);
    expect(req.method).toBe('POST');
  });

  it('should merge signal array', () => {
    const a = new AbortController();
    const b = new AbortController();
    const req = buildRequest({ path: 'https://example.com', signal: [a.signal, b.signal] }, JSON.stringify);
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
    const req = buildRequest({ path: 'https://example.com/path?existing=1', params: { added: '2' } }, JSON.stringify);
    expect(req.url).toBe('https://example.com/path?existing=1&added=2');
  });

  it('should handle params with trailing ? or & in existing query string', () => {
    expect(buildRequest({ path: 'https://example.com/path?', params: { added: '2' } }, JSON.stringify).url).toBe(
      'https://example.com/path?added=2',
    );
    expect(buildRequest({ path: 'https://example.com/path?existing=1&', params: { added: '2' } }, JSON.stringify).url).toBe(
      'https://example.com/path?existing=1&added=2',
    );
  });

  it('should insert params before hash fragment', () => {
    expect(buildRequest({ path: 'https://example.com/path#top', params: { added: '2' } }, JSON.stringify).url).toBe(
      'https://example.com/path?added=2#top',
    );
    expect(buildRequest({ path: 'https://example.com/path?existing=1#top', params: '?added=2' }, JSON.stringify).url).toBe(
      'https://example.com/path?existing=1&added=2#top',
    );
  });

  it('should resolve empty path to baseURL', () => {
    const req = buildRequest({ path: '', baseURL: 'https://api.example.com/items' }, JSON.stringify);
    expect(req.url).toBe('https://api.example.com/items');
  });

  it('should override baseURL with non-http scheme URLs like data:', () => {
    const dataUrl = 'data:text/plain;base64,SGVsbG8=';
    const req = buildRequest({ path: dataUrl, baseURL: 'https://api.example.com' }, JSON.stringify);
    expect(req.url).toBe(dataUrl);
  });

  it('should strip leading & from raw query string params', () => {
    expect(buildRequest({ path: 'https://example.com/path', params: '&foo=1' }, JSON.stringify).url).toBe(
      'https://example.com/path?foo=1',
    );
    expect(buildRequest({ path: 'https://example.com/path?a=0', params: '&&foo=1' }, JSON.stringify).url).toBe(
      'https://example.com/path?a=0&foo=1',
    );
  });

  it('should set Content-Type and serialize falsy JSON primitives', async () => {
    for (const [body, expected] of [
      [false, 'false'],
      [0, '0'],
      ['', '""'],
    ] as const) {
      const req = buildRequest({ path: 'https://example.com', method: 'POST', body }, JSON.stringify);
      expect(req.headers.get('Content-Type')).toBe('application/json;charset=UTF-8');
      expect(await req.text()).toBe(expected);
    }
  });
});

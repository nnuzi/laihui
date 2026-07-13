import { describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import { dedupe } from '../../src/middleware/dedupe.js';
import { retry } from '../../src/middleware/retry.js';
import { mockFetch, mockResponse } from '../test-utils.js';

describe('dedupe', () => {
  it('should deduplicate concurrent identical requests', async () => {
    const fetch = vi.fn().mockResolvedValue(
      mockResponse({
        json: () => Promise.resolve({ data: 'shared' }),
        clone() {
          return mockResponse({
            json: () => Promise.resolve({ data: 'shared' }),
          });
        },
      }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(dedupe());

    const [r1, r2] = await Promise.all([api.get('https://example.com/data'), api.get('https://example.com/data')]);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(r1).toBeDefined();
    expect(r2).toBeDefined();
  });

  it('should not deduplicate different URLs', async () => {
    const fetch = vi.fn().mockResolvedValue(mockResponse({ headers: new Headers() }));

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(dedupe());

    await Promise.all([api.get('https://example.com/a'), api.get('https://example.com/b')]);

    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('should not deduplicate different methods on the same URL', async () => {
    const fetch = vi.fn().mockResolvedValue(mockResponse({ headers: new Headers() }));

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(dedupe());

    await Promise.all([api.get('https://example.com/data'), api.post('https://example.com/data')]);

    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('should give each caller an independent Response clone', async () => {
    const fetch = vi.fn().mockResolvedValue(
      mockResponse({
        json: () => Promise.resolve({ data: 'original' }),
        clone() {
          return mockResponse({
            json: () => Promise.resolve({ data: 'original' }),
          });
        },
      }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(dedupe());

    const [r1, r2] = await Promise.all([
      api.get('https://example.com/data').json(),
      api.get('https://example.com/data').json(),
    ]);

    expect(r1).toEqual(r2);
  });

  it('should propagate errors to all callers', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Network failure'));

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(dedupe());

    const [e1, e2] = await Promise.allSettled([api.get('https://example.com/data'), api.get('https://example.com/data')]);

    expect(e1.status).toBe('rejected');
    expect(e2.status).toBe('rejected');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('should allow new requests after previous ones complete', async () => {
    let callCount = 0;
    const fetch = vi.fn().mockImplementation(() => {
      callCount++;
      return Promise.resolve(
        mockResponse({
          json: () => Promise.resolve({ call: callCount }),
        }),
      );
    });

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(dedupe());

    await Promise.all([api.get('https://example.com/data'), api.get('https://example.com/data')]);
    expect(fetch).toHaveBeenCalledTimes(1);

    await Promise.all([api.get('https://example.com/data'), api.get('https://example.com/data')]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('should support custom key function', async () => {
    const fetch = vi.fn().mockResolvedValue(mockResponse({ headers: new Headers() }));

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(dedupe({ keyFn: (req) => req.url.split('?')[0] ?? req.url }));

    await Promise.all([api.get('https://example.com/data?page=1'), api.get('https://example.com/data?page=2')]);

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('should work with retry middleware (dedupe outside)', async () => {
    let attempts = 0;
    const fetch = vi.fn().mockImplementation(() => {
      attempts++;
      if (attempts <= 1) return Promise.reject(new TypeError('First fail'));
      return Promise.resolve(
        mockResponse({
          json: () => Promise.resolve({ data: 'ok' }),
        }),
      );
    });

    mockFetch(fetch);
    const api = createFetch('https://api.example.com')
      .use(dedupe())
      .use(retry({ limit: 1, delay: 10, jitter: false }));

    const [r1, r2] = await Promise.all([api.get('https://example.com/data'), api.get('https://example.com/data')]);

    expect(await r1.json()).toEqual({ data: 'ok' });
    expect(await r2.json()).toEqual({ data: 'ok' });
  });

  it('should not leave stale entries after error', async () => {
    const fail = vi.fn().mockRejectedValue(new TypeError('Fail'));
    const succeed = vi.fn().mockResolvedValue(mockResponse({ headers: new Headers() }));

    const api = createFetch('https://api.example.com').use(dedupe());

    mockFetch(fail);
    const apiFail = api;
    await expect(
      Promise.all([apiFail.get('https://example.com/data'), apiFail.get('https://example.com/data')]),
    ).rejects.toThrow();

    mockFetch(succeed);
    const apiOk = api;
    const r = await apiOk.get('https://example.com/data');
    expect(r.ok).toBe(true);
    expect(succeed).toHaveBeenCalledTimes(1);
  });
});

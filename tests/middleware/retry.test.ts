import { describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import { RetryError } from '../../src/errors/index.js';
import { computeDelay, retry } from '../../src/middleware/retry.js';
import { mockFetch, mockResponse } from '../test-utils.js';

describe('computeDelay', () => {
  const defaults = {
    limit: 3,
    delay: 1000,
    backoff: 'exponential' as const,
    jitter: false,
    statusCodes: [429],
    methods: ['GET'],
  };

  it('should compute exponential backoff', () => {
    const d1 = computeDelay(1, defaults);
    const d2 = computeDelay(2, defaults);
    const d3 = computeDelay(3, defaults);
    expect(d1).toBe(1000);
    expect(d2).toBe(2000);
    expect(d3).toBe(4000);
  });

  it('should compute linear backoff', () => {
    const d1 = computeDelay(1, { ...defaults, backoff: 'linear' });
    const d2 = computeDelay(2, { ...defaults, backoff: 'linear' });
    const d3 = computeDelay(3, { ...defaults, backoff: 'linear' });
    expect(d1).toBe(1000);
    expect(d2).toBe(2000);
    expect(d3).toBe(3000);
  });

  it('should support custom backoff function', () => {
    const custom = (retryNum: number) => retryNum * 500;
    const d = computeDelay(3, { ...defaults, backoff: custom });
    expect(d).toBe(1500);
  });

  it('should apply jitter', () => {
    const delays = Array.from({ length: 100 }, () => computeDelay(2, { ...defaults, jitter: true }));
    const min = Math.min(...delays);
    const max = Math.max(...delays);
    expect(min).toBeGreaterThanOrEqual(1000);
    expect(max).toBeLessThanOrEqual(2000);
    expect(min).toBeLessThan(max);
  });
});

describe('retry middleware', () => {
  it('should retry on configured status code', async () => {
    let attempts = 0;
    const fetch = vi.fn().mockImplementation(() => {
      attempts++;
      if (attempts < 3) {
        return Promise.resolve(mockResponse({ ok: false, status: 429 }));
      }
      return Promise.resolve(mockResponse());
    });

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(retry({ limit: 3, delay: 10, jitter: false }));

    const res = await api.get('https://example.com');
    expect(res.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('should not retry on non-configured status code', async () => {
    const fetch = vi.fn().mockResolvedValue(mockResponse({ ok: false, status: 503 }));

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(retry({ limit: 3, delay: 10, jitter: false, statusCodes: [429] }));

    await expect(api.get('https://example.com')).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('should respect custom statusCodes filter', async () => {
    let attempts = 0;
    const fetch = vi.fn().mockImplementation(() => {
      attempts++;
      if (attempts < 2) {
        return Promise.resolve(mockResponse({ ok: false, status: 503 }));
      }
      return Promise.resolve(mockResponse());
    });

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(
      retry({ limit: 2, delay: 10, jitter: false, statusCodes: [503, 429] }),
    );

    const res = await api.get('https://example.com');
    expect(res.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('should not retry on non-GET method', async () => {
    const fetch = vi.fn().mockResolvedValue(mockResponse({ ok: false, status: 429 }));

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(
      retry({
        limit: 3,
        delay: 10,
        jitter: false,
        statusCodes: [429],
        methods: ['GET'],
      }),
    );

    await expect(api.post('https://example.com')).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('should throw when limit is 0', () => {
    expect(() => retry({ limit: 0 })).toThrow(TypeError);
    expect(() => retry({ limit: 0 })).toThrow(/limit/);
  });

  it('should retry on non-ok response with retryable status', async () => {
    let attempts = 0;
    const fetch = vi.fn().mockImplementation(() => {
      attempts++;
      if (attempts < 2) {
        return Promise.resolve(mockResponse({ ok: false, status: 500 }));
      }
      return Promise.resolve(mockResponse());
    });

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(retry({ limit: 2, delay: 10, jitter: false }));

    const res = await api.get('https://example.com');
    expect(res.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('should throw RetryError after exhausting all attempts', async () => {
    const fetch = vi.fn().mockResolvedValue(mockResponse({ ok: false, status: 500 }));

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(retry({ limit: 2, delay: 10, jitter: false }));

    await expect(api.get('https://example.com')).rejects.toThrow(RetryError);
  });

  it('should retry on non-AbortError network errors', async () => {
    let attempts = 0;
    const fetch = vi.fn().mockImplementation(() => {
      attempts++;
      if (attempts < 3) {
        return Promise.reject(new Error('Network failure'));
      }
      return Promise.resolve(mockResponse());
    });

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(retry({ limit: 3, delay: 10, jitter: false }));

    const res = await api.get('https://example.com');
    expect(res.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

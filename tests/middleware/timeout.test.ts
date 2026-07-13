import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import { AbortError, TimeoutError } from '../../src/errors/index.js';
import { timeout } from '../../src/middleware/timeout.js';
import { mockFetch, mockResponse } from '../test-utils.js';

describe('timeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should throw TimeoutError when request exceeds timeout', async () => {
    const fetch = vi.fn().mockImplementation(
      (req) =>
        new Promise((_resolve, reject) => {
          req.signal.addEventListener('abort', () => {
            reject(new DOMException('The operation timed out', 'TimeoutError'));
          });
        }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(timeout({ timeout: 5000 }));

    const promise = api.get('https://example.com');
    const assertion = expect(promise).rejects.toThrow(TimeoutError);
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;
  });

  it('should succeed when request completes before timeout', async () => {
    const fetch = vi.fn().mockResolvedValue(mockResponse());

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(timeout({ timeout: 5000 }));

    const res = await api.get('https://example.com');
    expect(res.status).toBe(200);
  });

  it('should have TimeoutError extend AbortError', async () => {
    const fetch = vi.fn().mockImplementation(
      (req) =>
        new Promise((_resolve, reject) => {
          req.signal.addEventListener('abort', () => {
            reject(new DOMException('The operation timed out', 'TimeoutError'));
          });
        }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(timeout({ timeout: 5000 }));

    const promise = api.get('https://example.com');
    const errPromise = promise.then(null, (e) => e);
    await vi.advanceTimersByTimeAsync(5000);

    const err = await errPromise;
    expect(err).toBeInstanceOf(TimeoutError);
    expect(err).toBeInstanceOf(AbortError);
  });

  it('should throw if timeout is <= 0', () => {
    expect(() => timeout({ timeout: 0 })).toThrow('Timeout must be greater than 0');
    expect(() => timeout({ timeout: -1 })).toThrow('Timeout must be greater than 0');
  });

  it('should merge with existing signal', async () => {
    const externalController = new AbortController();
    const fetch = vi.fn().mockImplementation(
      (req) =>
        new Promise((_resolve, reject) => {
          req.signal.addEventListener('abort', () => {
            reject(new DOMException('The operation timed out', 'TimeoutError'));
          });
        }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(timeout({ timeout: 5000 }));

    const promise = api.get('https://example.com', {
      signal: externalController.signal,
    });
    const assertion = expect(promise).rejects.toThrow(TimeoutError);
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;
  });

  it('should throw original error when request fails before timeout', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error('network error'));

    mockFetch(fetch);
    const api = createFetch('https://api.example.com').use(timeout({ timeout: 5000 }));

    await expect(api.get('https://example.com')).rejects.toThrow('network error');
  });
});

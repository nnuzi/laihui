import { describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import { auth } from '../../src/middleware/auth-refresh.js';
import { mockFetch, mockResponse } from '../test-utils.js';

describe('auth', () => {
  describe('token injection (without refresh)', () => {
    it('should inject Authorization header from getToken', async () => {
      const fetch = mockFetch((req: Request) => {
        expect(req.headers.get('Authorization')).toBe('Bearer my-token');
        return mockResponse();
      });

      const api = createFetch('https://api.example.com').use(auth({ getToken: () => 'my-token' }));

      await api.get('https://example.com');
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('should skip injection when getToken returns undefined', async () => {
      const fetch = mockFetch((req: Request) => {
        expect(req.headers.get('Authorization')).toBeNull();
        return mockResponse();
      });

      const api = createFetch('https://api.example.com').use(auth({ getToken: () => undefined }));

      await api.get('https://example.com');
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('should support custom applyToken', async () => {
      const fetch = mockFetch((req: Request) => {
        expect(req.headers.get('X-API-Key')).toBe('sk-abc');
        return mockResponse();
      });

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => 'sk-abc',
          applyToken: (req, token) => {
            const headers = new Headers(req.headers);
            headers.set('X-API-Key', token);
            return new Request(req, { headers });
          },
        }),
      );

      await api.get('https://example.com');
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('auto-refresh on 401', () => {
    it('should refresh token and retry on 401', async () => {
      let callCount = 0;
      const fetch = mockFetch(() => {
        callCount++;
        if (callCount === 1) return mockResponse({ ok: false, status: 401 });
        return mockResponse();
      });

      let storedToken = 'old-token';
      const refreshFn = vi.fn().mockImplementation(async () => {
        storedToken = 'new-token';
      });

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => storedToken,
          refreshToken: refreshFn,
        }),
      );

      const res = await api.get('https://example.com');
      expect(res.status).toBe(200);
      expect(refreshFn).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('should not call refresh on 200 response', async () => {
      const fetch = mockFetch(() => mockResponse());
      const refreshFn = vi.fn();

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => 'token',
          refreshToken: refreshFn,
        }),
      );

      await api.get('https://example.com');
      expect(refreshFn).not.toHaveBeenCalled();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('should not retry infinitely on consecutive 401s', async () => {
      const fetch = mockFetch(() => mockResponse({ ok: false, status: 401 }));
      const refreshFn = vi.fn().mockResolvedValue(undefined);

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => 'token',
          refreshToken: refreshFn,
        }),
      );

      await expect(api.get('https://example.com')).rejects.toThrow();
      // Called twice: original + retry, but no more
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(refreshFn).toHaveBeenCalledTimes(1);
    });

    it('should propagate refresh error to caller', async () => {
      mockFetch(() => mockResponse({ ok: false, status: 401 }));
      const refreshError = new Error('Refresh failed');
      const refreshFn = vi.fn().mockRejectedValue(refreshError);

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => 'token',
          refreshToken: refreshFn,
        }),
      );

      await expect(api.get('https://example.com')).rejects.toThrow(refreshError);
      expect(refreshFn).toHaveBeenCalledTimes(1);
    });

    it('should use fresh token from getToken after refresh', async () => {
      let callCount = 0;
      const fetch = mockFetch((req: Request) => {
        callCount++;
        if (callCount === 1) {
          expect(req.headers.get('Authorization')).toBe('Bearer old-token');
          return mockResponse({ ok: false, status: 401 });
        }
        expect(req.headers.get('Authorization')).toBe('Bearer new-token');
        return mockResponse();
      });

      let token = 'old-token';
      const refreshFn = vi.fn().mockImplementation(async () => {
        token = 'new-token';
      });

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => token,
          refreshToken: refreshFn,
        }),
      );

      await api.get('https://example.com');
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('should support custom shouldRefresh', async () => {
      let callCount = 0;
      const fetch = mockFetch(() => {
        callCount++;
        if (callCount === 1) return mockResponse({ ok: false, status: 403 });
        return mockResponse();
      });

      let token = 'old-token';
      const refreshFn = vi.fn().mockImplementation(async () => {
        token = 'new-token';
      });

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => token,
          refreshToken: refreshFn,
          shouldRefresh: (res) => res.status === 403,
        }),
      );

      const res = await api.get('https://example.com');
      expect(res.status).toBe(200);
      expect(refreshFn).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('concurrent refresh', () => {
    it('should only call refresh once for concurrent 401s', async () => {
      mockFetch(() => mockResponse({ ok: false, status: 401 }));

      let token = 'old-token';
      let refreshResolve!: () => void;
      const refreshPromise = new Promise<void>((resolve) => {
        refreshResolve = resolve;
      });
      const refreshFn = vi.fn().mockImplementation(async () => {
        await refreshPromise;
        token = 'new-token';
      });

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => token,
          refreshToken: refreshFn,
        }),
      );

      const p1 = api.get('https://example.com');
      const p2 = api.get('https://example.com');

      refreshResolve();
      const results = await Promise.allSettled([p1, p2]);

      expect(refreshFn).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(2);
    });

    it('should propagate refresh error to all concurrent callers', async () => {
      mockFetch(() => mockResponse({ ok: false, status: 401 }));

      const refreshError = new Error('Refresh failed');
      let refreshReject!: (err: Error) => void;
      const refreshPromise = new Promise<void>((_, reject) => {
        refreshReject = reject;
      });
      const refreshFn = vi.fn().mockImplementation(async () => {
        await refreshPromise;
      });

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => 'token',
          refreshToken: refreshFn,
        }),
      );

      const p1 = api.get('https://example.com');
      const p2 = api.get('https://example.com');

      refreshReject(refreshError);

      const results = await Promise.allSettled([p1, p2]);
      expect(refreshFn).toHaveBeenCalledTimes(1);
      expect(results[0].status).toBe('rejected');
      expect(results[1].status).toBe('rejected');
    });
  });

  describe('body preservation on retry', () => {
    it('should preserve POST body on retry after 401', async () => {
      let callCount = 0;
      mockFetch(async (req: Request) => {
        callCount++;
        const body = await req.clone().text();
        expect(body).toBe(JSON.stringify({ data: 'test' }));
        if (callCount === 1) return mockResponse({ ok: false, status: 401 });
        return mockResponse();
      });

      let token = 'old-token';
      const refreshFn = vi.fn().mockImplementation(async () => {
        token = 'new-token';
      });

      const api = createFetch('https://api.example.com').use(
        auth({
          getToken: () => token,
          refreshToken: refreshFn,
        }),
      );

      const res = await api.post('https://example.com', {
        headers: { 'content-type': 'application/json' },
        body: { data: 'test' },
      });
      expect(res.status).toBe(200);
      expect(callCount).toBe(2);
    });
  });

  it('should return early when refreshToken is not configured', async () => {
    const fetch = mockFetch(() => mockResponse({ ok: false, status: 401 }));
    const api = createFetch('https://api.example.com').use(auth({ getToken: () => 'token' }));

    await expect(api.get('https://example.com')).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('should throw original error when token does not change after refresh', async () => {
    const fetch = mockFetch(() => mockResponse({ ok: false, status: 401 }));
    const refreshFn = vi.fn().mockResolvedValue(undefined);
    const getToken = vi.fn().mockReturnValue('token');

    const api = createFetch('https://api.example.com').use(auth({ getToken, refreshToken: refreshFn }));

    await expect(api.get('https://example.com')).rejects.toThrow();
    expect(refreshFn).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

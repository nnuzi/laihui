import { describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import '../../src/patch/resource.js';
import { mockFetch, mockResponse } from '../test-utils.js';

function fullUrl(path: string): string {
  return `https://api.example.com${path}`;
}

describe('resource', () => {
  it('should GET list on list()', async () => {
    const fetch = vi.fn().mockResolvedValue(
      mockResponse({
        json: () => Promise.resolve([{ id: 1, name: 'a' }]),
      }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const data = await api.resource(fullUrl('/users')).list().json();
    expect(data).toEqual([{ id: 1, name: 'a' }]);
    expect((fetch.mock.calls[0] as unknown[])[0].method).toBe('GET');
    expect((fetch.mock.calls[0] as unknown[])[0].url).toBe(fullUrl('/users'));
  });

  it('should GET by id on get()', async () => {
    const fetch = vi.fn().mockResolvedValue(
      mockResponse({
        json: () => Promise.resolve({ id: 42, name: 'b' }),
      }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const user = await api.resource(fullUrl('/users')).get(42).json();
    expect(user).toEqual({ id: 42, name: 'b' });
    expect((fetch.mock.calls[0] as unknown[])[0].method).toBe('GET');
    expect((fetch.mock.calls[0] as unknown[])[0].url).toBe(fullUrl('/users/42'));
  });

  it('should POST with body on create()', async () => {
    const fetch = vi.fn().mockImplementation(async (req) => {
      const body = await req.json();
      return mockResponse({
        json: () => Promise.resolve({ ...(body as object), id: 1 }),
      });
    });

    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const data = await api.resource(fullUrl('/users')).create({ name: 'c' }).json();
    expect(data).toEqual({ id: 1, name: 'c' });
    expect((fetch.mock.calls[0] as unknown[])[0].method).toBe('POST');
    expect((fetch.mock.calls[0] as unknown[])[0].url).toBe(fullUrl('/users'));
  });

  it('should PUT with body on update()', async () => {
    const fetch = vi.fn().mockImplementation(async (req) => {
      const body = await req.json();
      return mockResponse({
        json: () => Promise.resolve({ ...(body as object), id: 7 }),
      });
    });

    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const data = await api.resource(fullUrl('/users')).update(7, { name: 'd' }).json();
    expect(data).toEqual({ id: 7, name: 'd' });
    expect((fetch.mock.calls[0] as unknown[])[0].method).toBe('PUT');
    expect((fetch.mock.calls[0] as unknown[])[0].url).toBe(fullUrl('/users/7'));
  });

  it('should DELETE on remove()', async () => {
    const fetch = vi.fn().mockResolvedValue(
      mockResponse({
        ok: true,
        status: 204,
        json: () => Promise.reject(new Error('no body')),
      }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const res = await api.resource(fullUrl('/users')).remove(99);
    expect(res.status).toBe(204);
    expect((fetch.mock.calls[0] as unknown[])[0].method).toBe('DELETE');
    expect((fetch.mock.calls[0] as unknown[])[0].url).toBe(fullUrl('/users/99'));
  });

  it('should support custom buildPath', async () => {
    const fetch = vi.fn().mockResolvedValue(
      mockResponse({
        json: () => Promise.resolve({ id: 'abc' }),
      }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const user = await api
      .resource(fullUrl('/getUser'), {
        buildPath: (base: string, id: string | number) => `${base}/${id}`,
      })
      .get('abc')
      .json();
    expect(user).toEqual({ id: 'abc' });
    expect((fetch.mock.calls[0] as unknown[])[0].url).toBe(fullUrl('/getUser/abc'));
  });

  it('should go through middleware pipeline', async () => {
    const fetch = vi.fn().mockResolvedValue(mockResponse());

    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const order: string[] = [];

    api.use(async (_ctx, next) => {
      order.push('before');
      await next();
      order.push('after');
    });

    await api.resource(fullUrl('/users')).get(1).json();
    expect(order).toEqual(['before', 'after']);
  });

  it('should have resource method after importing the module', () => {
    const api = createFetch('https://api.example.com');
    expect(typeof api.resource).toBe('function');
  });

  it('should work with baseURL from createFetch', async () => {
    const fetch = vi.fn().mockResolvedValue(
      mockResponse({
        json: () => Promise.resolve({ id: 5 }),
      }),
    );

    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const user = await api.resource('/users').get(5).json();
    expect(user).toEqual({ id: 5 });
    expect((fetch.mock.calls[0] as unknown[])[0].url).toBe(fullUrl('/users/5'));
  });
});

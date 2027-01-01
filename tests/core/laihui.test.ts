import { describe, expect, it, vi } from 'vitest';
import { laihui } from '../../src/core/laihui.js';
import { AbortError, FetchError, HTTPError, NetworkError } from '../../src/errors/index.js';
import type { StandardSchemaV1 } from '../../src/types/standardSchema.js';
import { mockFetch } from '../test-utils.js';

describe('laihui', () => {
  it('should create a fetch instance', () => {
    const api = laihui('https://api.example.com');
    expect(api).toBeDefined();
    expect(typeof api.get).toBe('function');
    expect(typeof api.post).toBe('function');
    expect(typeof api.put).toBe('function');
    expect(typeof api.patch).toBe('function');
    expect(typeof api.delete).toBe('function');
    expect(typeof api.head).toBe('function');
    expect(typeof api.options).toBe('function');
    expect(typeof api.trace).toBe('function');
    expect(typeof api.use).toBe('function');
    expect(typeof api.extend).toBe('function');
  });

  it('should perform a GET request', async () => {
    mockFetch();
    const api = laihui('');

    const response = await api.get('https://example.com');
    expect(response).toBeDefined();
    expect(typeof response.json).toBe('function');
  });

  it('should parse JSON response', async () => {
    mockFetch({
      text: () => Promise.resolve('{"data":"test"}'),
    });
    const api = laihui('');

    const data = await api.get('https://example.com').json();
    expect(data).toEqual({ data: 'test' });
  });

  it('should validate JSON response with a Standard Schema', async () => {
    mockFetch({
      text: () => Promise.resolve('{"data":"test"}'),
    });
    const api = laihui('');

    const schema: StandardSchemaV1<unknown, { data: string }> = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate(value) {
          const data = (value as { data: string }).data.toUpperCase();
          return { value: { data } };
        },
      },
    };

    const data: { data: string } = await api.get('https://example.com').json(schema);
    expect(data).toEqual({ data: 'TEST' });
  });

  it('should parse text response', async () => {
    mockFetch({
      text: () => Promise.resolve('test'),
    });
    const api = laihui('');

    const text = await api.get('https://example.com').text();
    expect(text).toBe('test');
  });

  it('should support baseURL', async () => {
    const fetch = mockFetch();
    const api = laihui('https://api.example.com');

    await api.get('/users');
    const request = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as Request;
    expect(request.url).toBe('https://api.example.com/users');
  });

  it('should merge headers with defaults on per-request override', async () => {
    const fetch = mockFetch();
    const api = laihui('').extend({
      headers: { Authorization: 'Bearer token' },
    });

    await api.get('https://example.com', { headers: { 'X-Custom': 'value' } });
    const request = ((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as Request;
    expect(request.headers.get('Authorization')).toBe('Bearer token');
    expect(request.headers.get('X-Custom')).toBe('value');
  });

  it('should support extend()', async () => {
    const fetch = mockFetch();
    const api = laihui('https://api.example.com');
    const admin = api.extend({ headers: { Authorization: 'Bearer admin' } });

    expect(admin).not.toBe(api);

    const adminResult = await admin.get('/users');
    expect(adminResult).toBeDefined();
    const request = ((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as Request;
    expect(request.url).toBe('https://api.example.com/users');
    expect(request.headers.get('Authorization')).toBe('Bearer admin');
  });

  it('should inherit params from extend() without per-request override', async () => {
    const fetch = mockFetch();
    const api = laihui('https://api.example.com').extend({
      params: { page: 1, size: 20 },
    });

    await api.get('/users');
    const request = ((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as Request;
    expect(request.url).toBe('https://api.example.com/users?page=1&size=20');
  });

  it('should replace extend() params when per-request params provided', async () => {
    const fetch = mockFetch();
    const api = laihui('https://api.example.com').extend({
      params: { page: 1, size: 20 },
    });

    await api.get('/users', { params: { page: 2 } });
    const request = ((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as Request;
    expect(request.url).toBe('https://api.example.com/users?page=2');
  });

  it('should inherit parent middlewares via extend()', async () => {
    mockFetch();
    const parent = laihui('');
    const order: string[] = [];
    parent.use(async (_ctx, next) => {
      order.push('parent-before');
      await next();
      order.push('parent-after');
    });

    const child = parent.extend({ headers: { Authorization: 'Bearer admin' } });
    child.use(async (_ctx, next) => {
      order.push('child-before');
      await next();
      order.push('child-after');
    });

    await child.get('https://example.com');
    expect(order).toEqual(['parent-before', 'child-before', 'child-after', 'parent-after']);
  });

  it('should not affect child when parent adds middleware after extend()', async () => {
    mockFetch();
    const parent = laihui('');
    parent.use(async (_ctx, next) => {
      await next();
    });

    const child = parent.extend({});

    parent.use(async () => {
      throw new Error('should not run in child');
    });

    await expect(child.get('https://example.com')).resolves.toBeDefined();
  });

  it('should pass parent middlewares through patch methods on extended instance', async () => {
    mockFetch();
    const parent = laihui('');
    const order: string[] = [];
    parent.use(async (_ctx, next) => {
      order.push('mw');
      await next();
    });

    const child = parent.extend({ headers: { Authorization: 'Bearer x' } });
    await child.get('https://example.com');
    expect(order).toEqual(['mw']);
  });

  it('should support middleware', async () => {
    mockFetch();
    const api = laihui('');

    const order: string[] = [];
    api.use(async (_ctx, next) => {
      order.push('before');
      await next();
      order.push('after');
    });

    await api.get('https://example.com');
    expect(order).toEqual(['before', 'after']);
  });

  it('should pass Context to middleware', async () => {
    mockFetch();
    const api = laihui('');

    let capturedUrl = '';
    api.use(async (ctx, next) => {
      capturedUrl = ctx.request.url;
      await next();
    });

    await api.get('https://example.com/test');
    expect(capturedUrl).toBe('https://example.com/test');
  });

  it('should support state sharing between middlewares', async () => {
    mockFetch();
    const api = laihui('');

    api.use(async (ctx, next) => {
      ctx.state.user = 'admin';
      await next();
    });

    let capturedState = '';
    api.use(async (ctx, next) => {
      await next();
      capturedState = ctx.state.user as string;
    });

    await api.get('https://example.com');
    expect(capturedState).toBe('admin');
  });

  it('should support HTTP methods', async () => {
    const fetch = mockFetch();
    const api = laihui('');

    const methods = ['post', 'put', 'patch', 'delete', 'head', 'options'] as const;
    for (const method of methods) {
      await api[method]('https://example.com');
      const request = (
        (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[methods.indexOf(method)] as unknown[]
      )[0] as Request;
      expect(request.method.toLowerCase()).toBe(method === 'delete' ? 'delete' : method);
    }
  });

  it('should throw HTTPError on non-ok response', async () => {
    mockFetch({ ok: false, status: 404 });
    const api = laihui('');

    await expect(api.get('https://example.com')).rejects.toThrow(HTTPError);
    await expect(api.get('https://example.com')).rejects.toThrow(/Response returned 404/);
  });

  it('should throw AbortError on abort', async () => {
    const controller = new AbortController();
    const fetch = vi.fn().mockImplementation(async () => {
      controller.abort();
      throw new DOMException('The operation was aborted', 'AbortError');
    });
    mockFetch(fetch);
    const api = laihui('');
    await expect(api.get('https://example.com', { signal: controller.signal })).rejects.toThrow(AbortError);
  });

  it('should throw NetworkError on network failure', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    mockFetch(fetch);
    const api = laihui('');
    await expect(api.get('https://example.com')).rejects.toThrow(NetworkError);
  });

  it('should allow calling laihui() without baseURL', async () => {
    const fetch = mockFetch();
    const api = laihui();

    await api.get('https://example.com/items');
    const request = ((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as Request;
    expect(request.url).toBe('https://example.com/items');
  });

  it('should merge and override parent headers in extend()', async () => {
    const fetch = mockFetch();
    const parent = laihui('https://api.example.com').extend({
      headers: { 'X-Base': '1', 'X-Override': 'parent' },
    });
    const child = parent.extend({
      headers: { Authorization: 'Bearer admin', 'X-Override': 'child' },
    });

    await child.get('/users');
    const request = ((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as Request;
    expect(request.headers.get('X-Base')).toBe('1');
    expect(request.headers.get('Authorization')).toBe('Bearer admin');
    expect(request.headers.get('X-Override')).toBe('child');
  });

  it('should combine parent, extend(), and per-request AbortSignals', async () => {
    const fetch = mockFetch();
    const parentController = new AbortController();
    const childController = new AbortController();
    const requestController = new AbortController();

    const child = laihui('https://api.example.com')
      .extend({ signal: parentController.signal })
      .extend({ signal: childController.signal });

    await child.get('/users', { signal: requestController.signal });
    const request = ((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as Request;
    expect(request.signal.aborted).toBe(false);

    parentController.abort();
    expect(request.signal.aborted).toBe(true);

    const requestController2 = new AbortController();
    const child2 = laihui('https://api.example.com')
      .extend({ signal: new AbortController().signal })
      .extend({ signal: requestController2.signal });
    await child2.get('/users');
    const request2 = ((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[1] as unknown[])[0] as Request;
    requestController2.abort();
    expect(request2.signal.aborted).toBe(true);
  });

  it('should throw TypeError instead of NetworkError when request body is already used', async () => {
    const fetch = mockFetch();
    const api = laihui('https://api.example.com').use(async (ctx, next) => {
      await ctx.request.text();
      await next();
    });

    const err = await api.post('/items', { body: { hello: 'world' } }).then(null, (e: unknown) => e);
    expect(err).toBeInstanceOf(TypeError);
    expect(err).not.toBeInstanceOf(NetworkError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('should throw AbortError for custom abort reasons and TimeoutError DOMExceptions', async () => {
    const customReason = new Error('user cancelled');
    const controller = new AbortController();
    const fetchCustom = vi.fn().mockImplementation(async () => {
      controller.abort(customReason);
      throw customReason;
    });
    mockFetch(fetchCustom);
    const api = laihui('https://api.example.com');

    const customErr = await api.get('/items', { signal: controller.signal }).then(null, (e: unknown) => e);
    expect(customErr).toBeInstanceOf(AbortError);
    expect((customErr as AbortError).cause).toBe(customReason);

    const fetchTimeout = vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    mockFetch(fetchTimeout);
    await expect(api.get('/items')).rejects.toThrow(AbortError);
  });

  it('should throw FetchError if middleware completes without producing a response', async () => {
    const fetch = mockFetch();
    const api = laihui('https://api.example.com').use(async () => {
      // intentionally short-circuit without calling next() or setting ctx.response
    });

    const err = await api.get('/items').then(null, (e: unknown) => e);
    expect(err).toBeInstanceOf(FetchError);
    expect((err as FetchError).message).toMatch(/without producing a response/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('should attach post-middleware context.request to HTTPError', async () => {
    mockFetch({ ok: false, status: 500 });
    let updatedRequest: Request | undefined;
    const api = laihui('https://api.example.com').use(async (ctx, next) => {
      const headers = new Headers(ctx.request.headers);
      headers.set('X-Trace', 'abc');
      updatedRequest = new Request(ctx.request, { headers });
      ctx.request = updatedRequest;
      await next();
    });

    const err = await api.get('/items').then(null, (e: unknown) => e);
    expect(err).toBeInstanceOf(HTTPError);
    expect((err as HTTPError).request).toBe(updatedRequest);
    expect((err as HTTPError).request.headers.get('X-Trace')).toBe('abc');
  });

  it('should compose relative baseURL and override with absolute or empty baseURL in extend()', async () => {
    const fetch = mockFetch();
    const base = laihui('https://api.example.com/');

    const v1 = base.extend({ baseURL: '/v1' });
    await v1.get('/users');
    expect((((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as Request).url).toBe(
      'https://api.example.com/v1/users',
    );

    const other = base.extend({ baseURL: 'https://other.example.com/api' });
    await other.get('/users');
    expect((((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[1] as unknown[])[0] as Request).url).toBe(
      'https://other.example.com/api/users',
    );

    const cleared = base.extend({ baseURL: '' });
    await cleared.get('https://direct.example.com/ping');
    expect((((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[2] as unknown[])[0] as Request).url).toBe(
      'https://direct.example.com/ping',
    );
  });

  it('should throw TypeError when use() receives a non-function', () => {
    const api = laihui('https://api.example.com');
    expect(() => api.use(null as unknown as Parameters<typeof api.use>[0])).toThrow(TypeError);
  });

  it('should preserve primitive abort reason as Error cause on AbortError', async () => {
    const controller = new AbortController();
    const fetch = vi.fn().mockImplementation(async () => {
      controller.abort('cancelled by user');
      throw 'cancelled by user';
    });
    mockFetch(fetch);
    const api = laihui('https://api.example.com');

    const err = await api.get('/items', { signal: controller.signal }).then(null, (e: unknown) => e);
    expect(err).toBeInstanceOf(AbortError);
    expect((err as AbortError).cause).toBeInstanceOf(Error);
    expect((err as AbortError).cause?.message).toBe('cancelled by user');
  });

  it('should rethrow FetchError directly in fetchHandler without wrapping', async () => {
    const original = new FetchError('custom fetch error', new Request('https://api.example.com/items'));
    const fetch = vi.fn().mockRejectedValue(original);
    mockFetch(fetch);
    const api = laihui('https://api.example.com');

    await expect(api.get('/items')).rejects.toBe(original);
  });
});

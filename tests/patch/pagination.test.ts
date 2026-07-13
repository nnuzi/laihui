import { describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import { mockFetch } from '../test-utils.js';
import '../../src/patch/pagination.js';

function makeItems(n: number): { id: number }[] {
  return Array.from({ length: n }, (_, i) => ({ id: i }));
}

function createPaginatedMock<T>(allItems: T[], total: number): (req: Request) => Promise<Response> {
  return vi.fn().mockImplementation(async (request: Request) => {
    const url = new URL(request.url);
    const page = parseInt(url.searchParams.get('page') || '1', 10) - 1;
    const size = parseInt(url.searchParams.get('size') || '20', 10);
    const start = page * size;
    const end = start + size;
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve({ data: allItems.slice(start, end), total }),
      clone: function () {
        return this;
      },
    } as Response;
  });
}

describe('pagination', () => {
  it('should load first page on next()', async () => {
    const items = makeItems(50);
    const mock = createPaginatedMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    const result = await pagination.next();
    expect(result.items).toHaveLength(10);
    expect(result.items[0].id).toBe(0);
    expect(result.page).toBe(1);
    expect(result.total).toBe(50);
    expect(result.next).toBe(true);
    expect(result.prev).toBe(false);
    expect(result.size).toBe(10);
  });

  it('should load next page on subsequent next()', async () => {
    const items = makeItems(50);
    const mock = createPaginatedMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    await pagination.next();
    const result = await pagination.next();
    expect(result.items).toHaveLength(10);
    expect(result.items[0].id).toBe(10);
    expect(result.page).toBe(2);
    expect(result.next).toBe(true);
    expect(result.prev).toBe(true);
  });

  it('should go back on prev()', async () => {
    const items = makeItems(50);
    const mock = createPaginatedMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    await pagination.next();
    await pagination.next();
    const result = await pagination.prev();
    expect(result.items[0].id).toBe(0);
    expect(result.page).toBe(1);
  });

  it('should return same page when prev() at first page', async () => {
    const items = makeItems(50);
    const mock = createPaginatedMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    await pagination.next();
    const first = await pagination.prev();
    expect(first.page).toBe(1);
    const again = await pagination.prev();
    expect(again.page).toBe(1);
    expect(again.items[0].id).toBe(0);
  });

  it('should jump to specific page via index()', async () => {
    const items = makeItems(50);
    const mock = createPaginatedMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    const result = await pagination.index(3);
    expect(result.items[0].id).toBe(20);
    expect(result.page).toBe(3);
  });

  it('should reload current page', async () => {
    const items = makeItems(50);
    const mock = createPaginatedMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    await pagination.index(2);
    const result = await pagination.reload();
    expect(result.items[0].id).toBe(10);
    expect(result.page).toBe(2);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('should load page 0 on reload() without prior load', async () => {
    const items = makeItems(10);
    const mock = createPaginatedMock(items, 10);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    const result = await pagination.reload();
    expect(result.page).toBe(1);
    expect(result.items).toHaveLength(10);
  });

  it('should report next=false on last page', async () => {
    const items = makeItems(25);
    const mock = createPaginatedMock(items, 25);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    const page0 = await pagination.next();
    expect(page0.next).toBe(true);
    const page1 = await pagination.next();
    expect(page1.next).toBe(true);
    const page2 = await pagination.next();
    expect(page2.next).toBe(false);
  });

  it('should handle empty result set', async () => {
    const mock = createPaginatedMock([], 0);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<never>('https://api.example.com/items', {
      size: 10,
    });

    const result = await pagination.next();
    expect(result.items).toHaveLength(0);
    expect(result.total).toBe(0);
    expect(result.next).toBe(false);
    expect(result.prev).toBe(false);
  });

  it('should respect fixed params', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve({ data: [{ id: 1 }], total: 1 }),
      clone: function () {
        return this;
      },
    } as Response);

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', undefined, {
      params: { status: 'published' },
    });

    await pagination.next();
    const req = ((mock as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as { url: string };
    const url = new URL(req.url);
    expect(url.searchParams.get('status')).toBe('published');
    expect(url.searchParams.get('page')).toBe('1');
  });

  it('should report state after load', async () => {
    const items = makeItems(30);
    const mock = createPaginatedMock(items, 30);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    expect(pagination.state.currentPage).toBe(1);
    expect(pagination.state.total).toBe(0);

    await pagination.next();
    expect(pagination.state.currentPage).toBe(1);
    expect(pagination.state.total).toBe(30);
  });

  it('should use default size of 10', async () => {
    const items = makeItems(50);
    const mock = createPaginatedMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items');

    await pagination.next();
    const req = ((mock as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as { url: string };
    const url = new URL(req.url);
    expect(url.searchParams.get('size')).toBe('10');
  });

  it('should go through middleware pipeline', async () => {
    const items = makeItems(10);
    const mock = createPaginatedMock(items, 10);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const order: string[] = [];

    api.use(async (_ctx, next) => {
      order.push('before');
      await next();
      order.push('after');
    });

    const pagination = api.pagination<{ id: number }>('https://api.example.com/items');
    await pagination.next();
    expect(order).toEqual(['before', 'after']);
  });

  it('should support custom paramNames', async () => {
    const items = makeItems(50);
    const mock = vi.fn().mockImplementation(async (request: Request) => {
      const url = new URL(request.url);
      const page = parseInt(url.searchParams.get('p') || '1', 10) - 1;
      const size = parseInt(url.searchParams.get('per_page') || '10', 10);
      const start = page * size;
      const end = start + size;
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: () => Promise.resolve({ data: items.slice(start, end), total: 50 }),
        clone: function () {
          return this;
        },
      } as Response;
    });

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', {
      size: 10,
      paramNames: { page: 'p', size: 'per_page' },
    });

    await pagination.next();
    const req = ((mock as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as { url: string };
    const url = new URL(req.url);
    expect(url.searchParams.get('p')).toBe('1');
    expect(url.searchParams.get('per_page')).toBe('10');
  });

  it('should throw HTTPError on non-ok responses', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Server Error',
      headers: new Headers(),
      json: () => Promise.resolve({}),
      clone: function () {
        return this;
      },
    } as Response);

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<unknown>('https://api.example.com/items');
    await expect(pagination.next()).rejects.toThrow(/Response returned 500/);
  });

  it('should merge user params with pagination params', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve({ data: [{ id: 1 }], total: 1 }),
      clone: function () {
        return this;
      },
    } as Response);

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>(
      'https://api.example.com/items',
      { size: 10 },
      { params: { status: 'published' } },
    );

    await pagination.next();
    const req = ((mock as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as { url: string };
    const url = new URL(req.url);
    expect(url.searchParams.get('status')).toBe('published');
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('size')).toBe('10');
  });

  it('should not accumulate when accumulate is false', async () => {
    const items = makeItems(30);
    const mock = createPaginatedMock(items, 30);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const pagination = api.pagination<{ id: number }>('https://api.example.com/items', { size: 10 });

    const page1 = await pagination.next();
    expect(page1.items).toHaveLength(10);
    expect(page1.items[0].id).toBe(0);

    const page2 = await pagination.next();
    expect(page2.items).toHaveLength(10);
    expect(page2.items[0].id).toBe(10);
  });
});

describe('pagination cursor mode', () => {
  function makeItems(n: number): { id: number }[] {
    return Array.from({ length: n }, (_, i) => ({ id: i }));
  }

  const allCursorItems = makeItems(6);

  function createCursorMock<T>(pages: T[][]): (req: Request) => Promise<Response> {
    return vi.fn().mockImplementation(async (request: Request) => {
      const url = new URL(request.url);
      const after = url.searchParams.get('after');
      let pageIndex = 0;
      if (after !== null) {
        pageIndex = parseInt(after, 10);
      }
      const items = pages[pageIndex] || [];
      const nextCursor = pageIndex + 1 < pages.length ? String(pageIndex + 1) : undefined;
      const prevCursor = pageIndex > 0 ? String(pageIndex - 1) : undefined;
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: () =>
          Promise.resolve({
            data: items,
            next_cursor: nextCursor,
            prev_cursor: prevCursor,
            total: items.length,
          }),
        clone: function () {
          return this;
        },
      } as Response;
    });
  }

  it('should load first page on next()', async () => {
    const mock = createCursorMock([makeItems(10), makeItems(10)]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      mode: 'cursor',
      size: 10,
      getNextCursor: (res: unknown) => (res as { next_cursor: string | undefined }).next_cursor,
      getPreviousCursor: (res: unknown) => (res as { prev_cursor: string | undefined }).prev_cursor,
    });

    const r = await p.next();
    expect(r.items).toHaveLength(10);
    expect(r.items[0].id).toBe(0);
    expect(r.next).toBe(true);
    expect(r.prev).toBe(false);
    expect(r.cursor).toBe('1');
    expect(r.previousCursor).toBeUndefined();
  });

  it('should go forward then back', async () => {
    const mock = createCursorMock([allCursorItems.slice(0, 3), allCursorItems.slice(3, 6)]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      mode: 'cursor',
      size: 3,
      getNextCursor: (res: unknown) => (res as { next_cursor: string | undefined }).next_cursor,
      getPreviousCursor: (res: unknown) => (res as { prev_cursor: string | undefined }).prev_cursor,
    });

    const page1 = await p.next();
    expect(page1.items[0].id).toBe(0);
    const page2 = await p.next();
    expect(page2.items[0].id).toBe(3);
    expect(page2.cursor).toBeUndefined();
    const back = await p.prev();
    expect(back.items[0].id).toBe(0);
    expect(back.page).toBe(1);
  });

  it('should report next=false when no more pages', async () => {
    const mock = createCursorMock([makeItems(3)]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      mode: 'cursor',
      size: 3,
      getNextCursor: (res: unknown) => (res as { next_cursor: string | undefined }).next_cursor,
      getPreviousCursor: (res: unknown) => (res as { prev_cursor: string | undefined }).prev_cursor,
    });

    p.prev;

    const r = await p.next();
    expect(r.items).toHaveLength(3);
    expect(r.next).toBe(false);
    expect(r.cursor).toBeUndefined();
  });

  it('should throw on index()', () => {
    const mock = createCursorMock([makeItems(3)]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      mode: 'cursor',
      getNextCursor: (res: unknown) => (res as { next_cursor: string | undefined }).next_cursor,
    });

    expect(() => p.index(2)).toThrow('index() is not supported in cursor mode');
  });

  it('should report cursor state', async () => {
    const mock = createCursorMock([makeItems(3), makeItems(3)]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      mode: 'cursor',
      size: 3,
      getNextCursor: (res: unknown) => (res as { next_cursor: string | undefined }).next_cursor,
      getPreviousCursor: (res: unknown) => (res as { prev_cursor: string | undefined }).prev_cursor,
    });

    expect(p.state.nextCursor).toBeUndefined();
    expect(p.state.previousCursor).toBeUndefined();

    await p.next();
    expect(p.state.nextCursor).toBe('1');
    expect(p.state.previousCursor).toBeUndefined();
  });

  it('should merge params with pagination params as string', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () =>
        Promise.resolve({
          data: [{ id: 1 }],
          total: 1,
          next_cursor: '2',
        }),
      clone: function () {
        return this;
      },
    } as Response);

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>(
      'https://api.example.com/items',
      {
        mode: 'cursor',
        size: 3,
        getNextCursor: (res: unknown) => (res as { next_cursor: string | undefined }).next_cursor,
      },
      { params: 'status=published' as string },
    );

    await p.next();
    const req = ((mock as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as { url: string };
    const url = new URL(req.url);
    expect(url.searchParams.get('status')).toBe('published');
    expect(url.searchParams.get('size')).toBe('3');
  });

  it('should merge params with pagination params as URLSearchParams', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () =>
        Promise.resolve({
          data: [{ id: 1 }],
          total: 1,
          next_cursor: '2',
        }),
      clone: function () {
        return this;
      },
    } as Response);

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>(
      'https://api.example.com/items',
      {
        mode: 'cursor',
        size: 3,
        getNextCursor: (res: unknown) => (res as { next_cursor: string | undefined }).next_cursor,
      },
      { params: new URLSearchParams('status=published') },
    );

    await p.next();
    const req = ((mock as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as { url: string };
    const url = new URL(req.url);
    expect(url.searchParams.get('status')).toBe('published');
    expect(url.searchParams.get('size')).toBe('3');
  });
});

describe('pagination offset mode', () => {
  function makeItems(n: number): { id: number }[] {
    return Array.from({ length: n }, (_, i) => ({ id: i }));
  }

  function createOffsetMock<T>(allItems: T[], total: number): (req: Request) => Promise<Response> {
    return vi.fn().mockImplementation(async (request: Request) => {
      const url = new URL(request.url);
      const offset = parseInt(url.searchParams.get('offset') || '0', 10);
      const limit = parseInt(url.searchParams.get('limit') || '10', 10);
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: () =>
          Promise.resolve({
            data: allItems.slice(offset, offset + limit),
            total,
          }),
        clone: function () {
          return this;
        },
      } as Response;
    });
  }

  it('should load first page on next()', async () => {
    const items = makeItems(50);
    const mock = createOffsetMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      mode: 'offset',
      size: 10,
    });

    const r = await p.next();
    expect(r.items).toHaveLength(10);
    expect(r.items[0].id).toBe(0);
    expect(r.page).toBe(1);
  });

  it('should go to next page', async () => {
    const items = makeItems(50);
    const mock = createOffsetMock(items, 50);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      mode: 'offset',
      size: 10,
    });

    await p.next();
    const r = await p.next();
    expect(r.items[0].id).toBe(10);
    expect(r.page).toBe(2);
  });
});

describe('pagination edge cases', () => {
  it('should handle response without data wrapper or total', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve([{ id: 1 }]),
      clone: function () {
        return this;
      },
    } as Response);

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      size: 10,
    });
    const r = await p.next();
    expect(r.items).toHaveLength(1);
    expect(r.total).toBe(0);
  });

  it('should work without getNextCursor in cursor mode', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve({ data: [{ id: 1 }] }),
      clone: function () {
        return this;
      },
    } as Response);

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      mode: 'cursor',
      size: 10,
    });
    const r = await p.next();
    expect(r.items).toHaveLength(1);
    expect(r.cursor).toBeUndefined();
  });
});

describe('pagination accumulate mode', () => {
  function makeItems(n: number): { id: number }[] {
    return Array.from({ length: n }, (_, i) => ({ id: i }));
  }

  function createPaginatedMock<T>(allItems: T[], total: number): (req: Request) => Promise<Response> {
    return vi.fn().mockImplementation(async (request: Request) => {
      const url = new URL(request.url);
      const page = parseInt(url.searchParams.get('page') || '1', 10) - 1;
      const size = parseInt(url.searchParams.get('size') || '10', 10);
      const start = page * size;
      const end = start + size;
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: () => Promise.resolve({ data: allItems.slice(start, end), total }),
        clone: function () {
          return this;
        },
      } as Response;
    });
  }

  it('should accumulate items on next()', async () => {
    const items = makeItems(30);
    const mock = createPaginatedMock(items, 30);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      size: 10,
      accumulate: true,
    });

    const page1 = await p.next();
    expect(page1.items).toHaveLength(10);

    const page2 = await p.next();
    expect(page2.items).toHaveLength(20);
    expect(page2.items[0].id).toBe(0);
    expect(page2.items[19].id).toBe(19);

    const page3 = await p.next();
    expect(page3.items).toHaveLength(30);
  });

  it('should expose pages via state', async () => {
    const items = makeItems(30);
    const mock = createPaginatedMock(items, 30);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      size: 10,
      accumulate: true,
    });

    await p.next();
    expect(p.state.pages).toHaveLength(1);
    await p.next();
    expect(p.state.pages).toHaveLength(2);
    expect((p.state.pages as { id: number }[][])[0]).toHaveLength(10);
    expect((p.state.pages as { id: number }[][])[1]).toHaveLength(10);
  });

  it('should trim pages on prev()', async () => {
    const items = makeItems(30);
    const mock = createPaginatedMock(items, 30);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const p = api.pagination<{ id: number }>('https://api.example.com/items', {
      size: 10,
      accumulate: true,
    });

    await p.next();
    await p.next();
    expect(p.state.pages).toHaveLength(2);

    await p.prev();
    expect(p.state.pages).toHaveLength(1);
    expect((p.state.pages as { id: number }[][])[0][0].id).toBe(0);
  });
});

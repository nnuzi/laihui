import { describe, expect, it } from 'vitest';
import { compose } from '../../src/core/compose.js';
import type { Context } from '../../src/types/middleware.js';

function createContext(overrides?: Partial<Context>): Context {
  return {
    request: new Request('https://example.com'),
    options: {},
    state: {},
    ...overrides,
  };
}

describe('compose', () => {
  it('should execute middleware in order', async () => {
    const order: number[] = [];
    const middleware = [
      async (_ctx: Context, next: () => Promise<void>) => {
        order.push(1);
        await next();
        order.push(4);
      },
      async (_ctx: Context, next: () => Promise<void>) => {
        order.push(2);
        await next();
        order.push(3);
      },
    ];

    await compose(middleware)(createContext());
    expect(order).toEqual([1, 2, 3, 4]);
  });

  it('should handle single middleware', async () => {
    const order: string[] = [];
    const middleware = [
      async (_ctx: Context, next: () => Promise<void>) => {
        order.push('before');
        await next();
        order.push('after');
      },
    ];

    await compose(middleware)(createContext());
    expect(order).toEqual(['before', 'after']);
  });

  it('should handle empty middleware array', async () => {
    await expect(compose([])(createContext())).resolves.toBeUndefined();
  });

  it('should pass context to middleware', async () => {
    let captured: Context | undefined;
    const middleware = [
      async (ctx: Context, next: () => Promise<void>) => {
        captured = ctx;
        await next();
      },
    ];

    const ctx = createContext();
    await compose(middleware)(ctx);
    expect(captured).toBe(ctx);
  });

  it('should allow middleware to modify context', async () => {
    const middleware = [
      async (ctx: Context, next: () => Promise<void>) => {
        ctx.state.modified = true;
        await next();
      },
    ];

    const ctx = createContext();
    await compose(middleware)(ctx);
    expect(ctx.state.modified).toBe(true);
  });

  it('should allow next() called multiple times (retry use case)', async () => {
    let count = 0;
    const middleware = [
      async (_ctx: Context, next: () => Promise<void>) => {
        await next();
        count++;
        await next();
        count++;
      },
      async (_ctx: Context, _next: () => Promise<void>) => {
        // innermost middleware, no next() needed
      },
    ];

    await compose(middleware)(createContext());
    expect(count).toBe(2);
  });

  it('should handle errors in middleware', async () => {
    const order: string[] = [];
    const middleware = [
      async (ctx: Context, next: () => Promise<void>) => {
        try {
          await next();
        } catch (error) {
          order.push('caught');
          ctx.state.error = error;
        }
      },
      async () => {
        order.push('throw');
        throw new Error('test error');
      },
    ];

    await compose(middleware)(createContext());
    expect(order).toEqual(['throw', 'caught']);
  });

  it('should convert synchronous throws into rejected promises', async () => {
    const middleware = [
      () => {
        throw new Error('sync boom');
      },
    ];

    await expect(compose(middleware)(createContext())).rejects.toThrow('sync boom');
  });
});

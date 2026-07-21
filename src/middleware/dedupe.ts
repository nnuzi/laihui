import type { Middleware } from '../types/middleware.js';

export interface DedupeOptions {
  keyFn?: (request: Request) => string;
}

function defaultKey(request: Request): string {
  return `${request.method}:${request.url}`;
}

export function dedupe(options?: DedupeOptions): Middleware {
  const inflight = new Map<string, Promise<Response>>();
  const getKey = options?.keyFn ?? defaultKey;

  return async (ctx, next) => {
    const key = getKey(ctx.request);
    const existing = inflight.get(key);

    if (existing) {
      ctx.state.otelDeduped = true;
      const res = await existing;
      ctx.response = res.clone();
      return;
    }

    const promise = (async () => {
      await next();
      return ctx.response as Response;
    })();

    inflight.set(key, promise);
    try {
      await promise;
    } finally {
      inflight.delete(key);
    }
  };
}

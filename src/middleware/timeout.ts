import { TimeoutError } from '../errors/index.js';
import type { Middleware } from '../types/middleware.js';
import { mergeSignals } from '../utils/signal.js';

export interface TimeoutOptions {
  timeout: number;
}

export function timeout(options: TimeoutOptions): Middleware {
  const { timeout: ms } = options;
  if (ms <= 0) throw new Error('Timeout must be greater than 0');

  return async (ctx, next) => {
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException('The operation timed out', 'TimeoutError'));
    }, ms);

    try {
      const combinedSignal = mergeSignals([ctx.request.signal, controller.signal]);
      ctx.request = new Request(ctx.request, { signal: combinedSignal });

      await next();
    } catch (error) {
      if (timedOut) {
        throw new TimeoutError(ctx.request);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
}

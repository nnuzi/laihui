import { AbortError, FetchError } from '../errors/index.js';
import type { Middleware } from '../types/middleware.js';
import { TimeoutError } from './timeout.js';

export class RetryError extends FetchError {
  constructor(
    request: Request,
    public attempts: number,
    override cause?: Error,
  ) {
    super(`Retry failed after ${attempts} attempts`, request, undefined, cause);
    this.name = 'RetryError';
  }
}

export interface RetryOptions {
  limit?: number;
  delay?: number;
  backoff?: 'exponential' | 'linear' | ((retryNum: number) => number);
  jitter?: boolean;
  statusCodes?: number[];
  methods?: string[];
}

export function computeDelay(retryNum: number, retry: Required<RetryOptions>): number {
  let delay: number;

  if (typeof retry.backoff === 'function') {
    delay = retry.backoff(retryNum);
  } else if (retry.backoff === 'linear') {
    delay = retry.delay * retryNum;
  } else {
    delay = retry.delay * 2 ** (retryNum - 1);
  }

  if (retry.jitter) {
    delay = delay * (0.5 + Math.random() * 0.5);
  }

  return Math.floor(delay);
}

const DEFAULTS: Required<RetryOptions> = {
  limit: 1,
  delay: 1000,
  backoff: 'exponential',
  jitter: true,
  statusCodes: [408, 413, 429, 500, 502, 503, 504],
  methods: ['GET', 'PUT', 'HEAD', 'DELETE', 'OPTIONS', 'TRACE'],
};

export function retry(options?: Partial<RetryOptions>): Middleware {
  const opts: Required<RetryOptions> = { ...DEFAULTS, ...options };

  if (opts.limit <= 0) {
    throw new TypeError('retry: limit must be greater than 0');
  }

  return async (ctx, next) => {
    if (!opts.methods.includes(ctx.request.method)) {
      return await next();
    }

    let lastError: Error | undefined;
    for (let tryCount = 0; tryCount <= opts.limit; tryCount++) {
      if (tryCount > 0) {
        const delay = computeDelay(tryCount, opts);
        await sleep(delay);
        ctx.state.retryAttempt = tryCount;
      }

      try {
        await next();
        if (ctx.response && !isRetryableStatus(ctx.response.status, opts)) {
          return;
        }
        if (ctx.response) {
          lastError = new Error(`Retryable status ${ctx.response.status}`);
        }
      } catch (error) {
        if (error instanceof AbortError || error instanceof TimeoutError) {
          throw error;
        }
        lastError = error instanceof Error ? error : new Error(String(error));
      }

      if (tryCount >= opts.limit) {
        throw new RetryError(ctx.request, opts.limit, lastError);
      }
    }
  };
}

function isRetryableStatus(status: number, retry: Required<RetryOptions>): boolean {
  return retry.statusCodes.includes(status);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

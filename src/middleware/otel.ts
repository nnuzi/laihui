import { context, propagation, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import type { Middleware } from '../types/middleware.js';

export interface OtelOptions {
  tracerName?: string;
  attributes?: Record<string, string | number | boolean>;
}

const headerSetter = {
  set(carrier: Headers, key: string, value: string) {
    carrier.set(key, value);
  },
};

export function otel(options?: OtelOptions): Middleware {
  const tracerName = options?.tracerName ?? 'laihui';
  const tracer = trace.getTracer(tracerName);

  return async (ctx, next) => {
    const url = new URL(ctx.request.url);
    const spanName = `${ctx.request.method} ${url.pathname}`;

    const span = tracer.startSpan(spanName, {
      kind: SpanKind.CLIENT,
      attributes: {
        'http.method': ctx.request.method,
        'http.url': ctx.request.url,
        ...options?.attributes,
      },
    });

    const ctxWithSpan = trace.setSpan(context.active(), span);
    propagation.inject(ctxWithSpan, ctx.request.headers, headerSetter);

    try {
      await context.with(ctxWithSpan, () => next());
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (error as Error).message });
      throw error;
    } finally {
      if (ctx.response) {
        span.setAttribute('http.status_code', ctx.response.status);
        if (ctx.response.status >= 400) {
          span.setStatus({ code: SpanStatusCode.ERROR, message: `HTTP ${ctx.response.status}` });
          span.recordException(new Error(`HTTP ${ctx.response.status} ${ctx.response.statusText}`));
        }
      }
      if (ctx.state.retryAttempt) {
        span.setAttribute('retry.attempt', ctx.state.retryAttempt as number);
      }
      if (ctx.state.authRefreshed) {
        span.setAttribute('auth.refreshed', true);
      }
      if (ctx.state.otelTimeout) {
        span.setAttribute('otel.timeout', true);
      }
      if (ctx.state.otelDeduped) {
        span.setAttribute('otel.deduped', true);
      }
      span.end();
    }
  };
}

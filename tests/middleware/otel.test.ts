import { propagation, SpanStatusCode } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { laihui } from '../../src/core/laihui.js';
import { dedupe } from '../../src/middleware/dedupe.js';
import { otel } from '../../src/middleware/otel.js';
import { retry } from '../../src/middleware/retry.js';
import { timeout } from '../../src/middleware/timeout.js';
import { mockFetch, mockResponse } from '../test-utils.js';

const exporter = new InMemorySpanExporter();
const URL_ROOT = 'https://example.com';

beforeAll(() => {
  const provider = new BasicTracerProvider();
  provider.addSpanProcessor(new SimpleSpanProcessor(exporter));
  provider.register();
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
});

beforeEach(() => {
  exporter.reset();
});

describe('otel middleware - basic span', () => {
  it('should create a span with method and pathname', async () => {
    mockFetch();

    const api = laihui('').use(otel());
    await api.get(`${URL_ROOT}/users`);

    const spans = exporter.getFinishedSpans();
    expect(spans).toHaveLength(1);
    expect(spans[0].name).toBe('GET /users');
  });

  it('should set http.method, http.url, and http.status_code attributes', async () => {
    mockFetch();

    const api = laihui('').use(otel());
    await api.get(`${URL_ROOT}/users`);

    const span = exporter.getFinishedSpans()[0];
    expect(span.attributes['http.method']).toBe('GET');
    expect(span.attributes['http.url']).toBe(`${URL_ROOT}/users`);
    expect(span.attributes['http.status_code']).toBe(200);
  });

  it('should inject traceparent into request headers', async () => {
    const fetch = mockFetch((req: Request) => {
      const tp = req.headers.get('traceparent');
      expect(tp).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
      return mockResponse();
    });

    const api = laihui('').use(otel());
    await api.get(`${URL_ROOT}/users`);

    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('otel middleware - ctx.state attributes', () => {
  it('should set otel.timeout when timeout middleware fires', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(
      (req: Request) =>
        new Promise((_resolve, reject) => {
          req.signal.addEventListener('abort', () => {
            reject(new DOMException('The operation timed out', 'TimeoutError'));
          });
        }),
    );

    mockFetch(fetch);
    const api = laihui('')
      .use(otel())
      .use(timeout({ timeout: 5000 }));

    const promise = api.get(`${URL_ROOT}/data`);
    const assertion = expect(promise).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;

    const span = exporter.getFinishedSpans()[0];
    expect(span.attributes['otel.timeout']).toBe(true);
    vi.useRealTimers();
  });

  it('should mark otel.deduped on deduplicated requests', async () => {
    const fetch = vi.fn().mockResolvedValue(
      mockResponse({
        clone() {
          return mockResponse();
        },
      }),
    );

    mockFetch(fetch);
    const api = laihui('').use(otel()).use(dedupe());

    await Promise.all([api.get(`${URL_ROOT}/data`), api.get(`${URL_ROOT}/data`)]);

    const spans = exporter.getFinishedSpans();
    expect(spans).toHaveLength(2);
    const dedupedSpans = spans.filter((s) => s.attributes['otel.deduped'] === true);
    expect(dedupedSpans).toHaveLength(1);
  });

  it('should set retry.attempt on retried requests', { timeout: 10_000 }, async () => {
    let attempts = 0;
    const fetch = vi.fn().mockImplementation(() => {
      attempts++;
      if (attempts < 3) {
        return Promise.resolve(mockResponse({ ok: false, status: 429 }));
      }
      return Promise.resolve(mockResponse());
    });

    mockFetch(fetch);
    const api = laihui('')
      .use(otel())
      .use(retry({ limit: 3, delay: 1, jitter: false }));

    await api.get(`${URL_ROOT}/data`);

    const span = exporter.getFinishedSpans()[0];
    expect(span.attributes['retry.attempt']).toBe(2);
  });
});

describe('otel middleware - error handling', () => {
  it('should set status to ERROR and record exception on network errors', async () => {
    mockFetch(() => Promise.reject(new TypeError('Network error')));

    const api = laihui('').use(otel());
    await expect(api.get(`${URL_ROOT}/users`)).rejects.toThrow();

    const span = exporter.getFinishedSpans()[0];
    expect(span.status.code).toBe(SpanStatusCode.ERROR);
    expect(span.events.length).toBeGreaterThanOrEqual(1);
    expect(span.events[0].name).toBe('exception');
  });

  it('should set status to ERROR on 4xx response', async () => {
    mockFetch(mockResponse({ ok: false, status: 404 }));

    const api = laihui('').use(otel());
    await expect(api.get(`${URL_ROOT}/not-found`)).rejects.toThrow();

    const span = exporter.getFinishedSpans()[0];
    expect(span.attributes['http.status_code']).toBe(404);
    expect(span.status.code).toBe(SpanStatusCode.ERROR);
    expect(span.events.length).toBeGreaterThanOrEqual(1);
  });
});

describe('otel middleware - custom options', () => {
  it('should accept a custom tracerName', async () => {
    mockFetch();

    const api = laihui('').use(otel({ tracerName: 'my-app' }));
    await api.get(`${URL_ROOT}/users`);

    const spans = exporter.getFinishedSpans();
    expect(spans).toHaveLength(1);
  });

  it('should merge custom attributes into the span', async () => {
    mockFetch();

    const api = laihui('').use(otel({ attributes: { environment: 'test', version: '1.0' } }));
    await api.get(`${URL_ROOT}/users`);

    const span = exporter.getFinishedSpans()[0];
    expect(span.attributes.environment).toBe('test');
    expect(span.attributes.version).toBe('1.0');
  });
});

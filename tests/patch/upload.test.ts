import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import { supportsRequestStreams } from '../../src/patch/upload/index.js';
import { mockFetch } from '../test-utils.js';
import '../../src/patch/upload/index.js';

function okResponse(): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: new Headers({ 'content-type': 'application/json' }),
    clone() {
      return this;
    },
  } as unknown as Response;
}

async function drainBody(req: Request): Promise<void> {
  if (req.body) {
    const reader = (req.body as ReadableStream<Uint8Array>).getReader();
    while (!(await reader.read()).done) {
      // drain to trigger upload progress counting
    }
  }
}

describe('supportsRequestStreams', () => {
  it('should detect support in the current runtime', () => {
    expect(typeof supportsRequestStreams()).toBe('boolean');
  });
});

describe('upload', () => {
  afterEach(() => {
    // biome-ignore lint/suspicious/noExplicitAny: test global cleanup
    delete (globalThis as any).window;
    // biome-ignore lint/suspicious/noExplicitAny: test global cleanup
    delete (globalThis as any).XMLHttpRequest;
    vi.restoreAllMocks();
  });

  it('should upload via fetch-stream with progress', async () => {
    const fetch = vi.fn().mockImplementation(async (req: Request) => {
      await drainBody(req);
      return okResponse();
    });
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const file = new Blob(['hello world']); // 11 bytes
    const progress = vi.fn();
    const res = await api.upload('https://example.com/upload', file, {
      transport: 'fetch',
      onProgress: progress,
    });

    expect(res.status).toBe(200);
    expect(progress).toHaveBeenCalled();
    const last = progress.mock.calls.at(-1)?.[0];
    expect(last).toEqual({ transferred: 11, total: 11, percent: 1 });
  });

  it('should go through middleware pipeline', async () => {
    const fetch = vi.fn().mockImplementation(async (req: Request) => {
      await drainBody(req);
      return okResponse();
    });
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const order: string[] = [];
    api.use(async (_ctx, next) => {
      order.push('before');
      await next();
      order.push('after');
    });

    await api.upload('https://example.com/upload', new Blob(['data']), { transport: 'fetch' });
    expect(order).toEqual(['before', 'after']);
  });

  it('should use PUT when configured', async () => {
    const fetch = vi.fn().mockImplementation(async (req: Request) => {
      expect(req.method).toBe('PUT');
      await drainBody(req);
      return okResponse();
    });
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    await api.upload('https://example.com/upload', new Blob(['data']), { transport: 'fetch', method: 'PUT' });
    expect(fetch).toHaveBeenCalled();
  });

  it('should warn and degrade to progress-less upload when streams unsupported', async () => {
    const OrigReadableStream = globalThis.ReadableStream;
    // biome-ignore lint/suspicious/noExplicitAny: simulate unsupported request streams
    (globalThis as any).ReadableStream = class {
      constructor() {
        throw new Error('request streams unsupported');
      }
    };
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const fetch = vi.fn().mockResolvedValue(okResponse());
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    try {
      const progress = vi.fn();
      const res = await api.upload('https://example.com/upload', new Blob(['data']), { onProgress: progress });
      expect(res.status).toBe(200);
      expect(warnSpy).toHaveBeenCalledOnce();
      expect(progress).not.toHaveBeenCalled();
    } finally {
      globalThis.ReadableStream = OrigReadableStream;
    }
  });

  it('should abort', async () => {
    const fetch = vi.fn().mockImplementation(
      (req: Request) =>
        new Promise<Response>((_resolve, reject) => {
          req.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
        }),
    );
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const task = api.upload('https://example.com/upload', new Blob(['data']), { transport: 'fetch' });
    task.abort();

    await expect(task).rejects.toThrow();
    expect(task.state.status).toBe('aborted');
  });

  it('should emit error event on failure', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error('boom'));
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const onError = vi.fn();
    const task = api.upload('https://example.com/upload', new Blob(['data']), { transport: 'fetch' }).on('error', onError);

    await expect(task).rejects.toThrow();
    expect(onError).toHaveBeenCalled();
    expect(task.state.status).toBe('error');
  });
});

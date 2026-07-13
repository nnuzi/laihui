import { describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import { mockFetch } from '../test-utils.js';
import '../../src/patch/download.js';

const enc = new TextEncoder();
const dec = new TextDecoder();

function makeStream(chunks: string[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(enc.encode(chunks[i] as string));
      i++;
    },
  });
}

function hangingStream(signal: AbortSignal, chunks: string[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream({
    start(controller) {
      signal.addEventListener(
        'abort',
        () => {
          try {
            controller.error(new DOMException('aborted', 'AbortError'));
          } catch {
            // stream already closed
          }
        },
        { once: true },
      );
    },
    pull(controller) {
      if (i < chunks.length) {
        controller.enqueue(enc.encode(chunks[i] as string));
        i++;
        return;
      }
      return new Promise<void>(() => {
        // hang until the stream is errored via abort
      });
    },
  });
}

function mockResp(makeBody: () => ReadableStream<Uint8Array>, headers: Record<string, string> = {}, status = 200): Response {
  const h = new Headers(headers);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: 'OK',
    headers: h,
    body: makeBody(),
    clone() {
      return mockResp(makeBody, headers, status);
    },
  } as unknown as Response;
}

describe('download', () => {
  it('should download and report progress', async () => {
    const fetch = vi
      .fn()
      .mockImplementation(async () => mockResp(() => makeStream(['hello ', 'world']), { 'content-length': '11' }));
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const progress = vi.fn();
    const task = api.download('https://example.com/file', { onProgress: progress });
    const result = await task;

    expect(dec.decode(result as Uint8Array)).toBe('hello world');
    expect(task.state.status).toBe('done');
    expect(progress).toHaveBeenCalledTimes(2);
    expect(progress).toHaveBeenNthCalledWith(1, { transferred: 6, total: 11, percent: 6 / 11 });
    expect(progress).toHaveBeenNthCalledWith(2, { transferred: 11, total: 11, percent: 1 });
  });

  it('should return Uint8Array via done()', async () => {
    const fetch = vi.fn().mockImplementation(async () => mockResp(() => makeStream(['abc'])));
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const result = await api.download('https://example.com/file').done();
    expect(result).toBeInstanceOf(Uint8Array);
    expect(dec.decode(result as Uint8Array)).toBe('abc');
  });

  it('should handle missing Content-Length (percent 0)', async () => {
    const fetch = vi.fn().mockImplementation(async () => mockResp(() => makeStream(['abc', 'def'])));
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const progress = vi.fn();
    await api.download('https://example.com/file', { onProgress: progress });

    expect(progress).toHaveBeenNthCalledWith(1, { transferred: 3, total: 0, percent: 0 });
    expect(progress).toHaveBeenNthCalledWith(2, { transferred: 6, total: 0, percent: 0 });
  });

  it('should go through middleware pipeline', async () => {
    const fetch = vi.fn().mockImplementation(async () => mockResp(() => makeStream(['x'])));
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');
    const order: string[] = [];
    api.use(async (_ctx, next) => {
      order.push('before');
      await next();
      order.push('after');
    });

    await api.download('https://example.com/file');
    expect(order).toEqual(['before', 'after']);
  });

  it('should resume with Range and If-Range headers', async () => {
    const captured: Headers[] = [];
    let call = 0;
    const fetch = vi.fn().mockImplementation(async (req: Request) => {
      captured.push(req.headers);
      call++;
      if (call === 1) {
        return mockResp(() => hangingStream(req.signal, ['part1-']), { 'content-length': '12', etag: '"v1"' }, 200);
      }
      return mockResp(() => makeStream(['part2!']), {}, 206);
    });
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const task = api.download('https://example.com/file');
    await vi.waitFor(() => expect(task.state.transferred).toBe(6));
    task.pause();
    await vi.waitFor(() => expect(task.state.status).toBe('paused'));
    task.resume();

    const result = await task;
    expect(dec.decode(result as Uint8Array)).toBe('part1-part2!');
    expect(captured[1]?.get('Range')).toBe('bytes=6-');
    expect(captured[1]?.get('If-Range')).toBe('"v1"');
  });

  it('should restart from scratch when server ignores Range (200)', async () => {
    let call = 0;
    const fetch = vi.fn().mockImplementation(async (req: Request) => {
      call++;
      if (call === 1) {
        return mockResp(() => hangingStream(req.signal, ['aa']), { 'content-length': '4' }, 200);
      }
      return mockResp(() => makeStream(['full']), { 'content-length': '4' }, 200);
    });
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const task = api.download('https://example.com/file');
    await vi.waitFor(() => expect(task.state.transferred).toBe(2));
    task.pause();
    await vi.waitFor(() => expect(task.state.status).toBe('paused'));
    task.resume();

    const result = await task;
    expect(dec.decode(result as Uint8Array)).toBe('full');
  });

  it('should abort', async () => {
    const fetch = vi.fn().mockImplementation(async (req: Request) => mockResp(() => hangingStream(req.signal, ['ab'])));
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const task = api.download('https://example.com/file');
    await vi.waitFor(() => expect(task.state.transferred).toBe(2));
    task.abort();

    await expect(task).rejects.toThrow();
    expect(task.state.status).toBe('aborted');
  });

  it('should emit error event on failure', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error('boom'));
    mockFetch(fetch);
    const api = createFetch('https://api.example.com');

    const onError = vi.fn();
    const task = api.download('https://example.com/file').on('error', onError);

    await expect(task).rejects.toThrow();
    expect(onError).toHaveBeenCalled();
    expect(task.state.status).toBe('error');
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFetch } from '../../src/core/createFetch.js';
import { mockFetch } from '../test-utils.js';
import '../../src/patch/poll.js';

function createPollMock<T>(responses: T[]): (req: Request) => Promise<Response> {
  let i = 0;
  return vi.fn().mockImplementation(async () => {
    const data = responses[i++];
    if (i > responses.length) i = responses.length;
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve(data),
      clone: function () {
        return this;
      },
    } as Response;
  });
}

describe('poll', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('should fetch once on next()', async () => {
    const mock = createPollMock([{ status: 'pending' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1');

    const result = await poll.next();
    expect(result.data).toEqual({ status: 'pending' });
    expect(result.attempt).toBe(1);
    expect(result.done).toBe(false);
  });

  it('should increment attempt on each next()', async () => {
    const mock = createPollMock([{ status: 'a' }, { status: 'b' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1');

    const r1 = await poll.next();
    expect(r1.attempt).toBe(1);
    const r2 = await poll.next();
    expect(r2.attempt).toBe(2);
  });

  it('should report done=true when condition met', async () => {
    const mock = createPollMock([{ status: 'completed' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1', {
      condition: (data: { status: string }) => data.status === 'completed',
    });

    const result = await poll.next();
    expect(result.done).toBe(true);
  });

  it('should auto-poll on start() and stop on condition met', async () => {
    const mock = createPollMock([{ status: 'pending' }, { status: 'running' }, { status: 'completed' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1', {
      interval: 100,
      condition: (data: { status: string }) => data.status === 'completed',
    });

    const onData = vi.fn();
    const onDone = vi.fn();
    poll.on('data', onData).on('done', onDone);
    poll.start();

    await vi.advanceTimersByTimeAsync(300);
    expect(onData).toHaveBeenCalledTimes(3);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(poll.state.polling).toBe(false);
  });

  it('should stop on maxAttempts', async () => {
    const mock = createPollMock([{ status: 'pending' }, { status: 'pending' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1', {
      interval: 100,
      maxAttempts: 2,
    });

    const onDone = vi.fn();
    poll.on('done', onDone);
    poll.start();

    await vi.advanceTimersByTimeAsync(300);
    expect(onDone).toHaveBeenCalledTimes(1);
    const call = onDone.mock.calls[0] as unknown[];
    expect((call[0] as { done: boolean }).done).toBe(false);
    expect((call[0] as { attempt: number }).attempt).toBe(2);
    expect(poll.state.polling).toBe(false);
  });

  it('should stop on totalTimeout', async () => {
    const mock = createPollMock([{ status: 'pending' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1', {
      interval: 100,
      totalTimeout: 200,
    });

    const onError = vi.fn();
    poll.on('error', onError);
    poll.start();

    await vi.advanceTimersByTimeAsync(500);
    expect(onError).toHaveBeenCalledTimes(1);
    const call = onError.mock.calls[0] as unknown[];
    expect((call[0] as Error).message).toBe('Polling timed out');
    expect(poll.state.polling).toBe(false);
  });

  it('should report state', async () => {
    const mock = createPollMock([{ status: 'ok' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1');

    expect(poll.state.polling).toBe(false);
    expect(poll.state.attempt).toBe(0);
    expect(poll.state.data).toBeUndefined();
    expect(poll.state.error).toBeUndefined();

    await poll.next();
    expect(poll.state.attempt).toBe(1);
    expect(poll.state.data).toEqual({ status: 'ok' });
  });

  it('should emit stop event on stop()', async () => {
    const mock = createPollMock([{ status: 'pending' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1', { interval: 100 });

    const onStop = vi.fn();
    poll.on('stop', onStop).start();
    poll.stop();

    expect(onStop).toHaveBeenCalledTimes(1);
    expect(poll.state.polling).toBe(false);
  });

  it('should go through middleware pipeline', async () => {
    const mock = createPollMock([{ status: 'ok' }]);
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const order: string[] = [];

    api.use(async (_ctx, next) => {
      order.push('before');
      await next();
      order.push('after');
    });

    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1');
    await poll.next();
    expect(order).toEqual(['before', 'after']);
  });

  it('should throw on invalid interval', () => {
    const api = createFetch('https://api.example.com');
    const poll = api.poll<unknown>('https://api.example.com/jobs/1', {
      interval: 100,
    });
    expect(() => poll.start(0)).toThrow('Polling interval must be greater than 0');
  });

  it('should respect fixed params', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve({ status: 'ok' }),
      clone: function () {
        return this;
      },
    } as Response);

    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<{ status: string }>('https://api.example.com/jobs/1', {
      params: { token: 'abc' },
    });
    await poll.next();

    const req = ((mock as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[])[0] as { url: string };
    const url = new URL(req.url);
    expect(url.searchParams.get('token')).toBe('abc');
  });

  it('should emit error event when adapter throws', async () => {
    const mock = vi.fn<(req: Request) => Promise<Response>>().mockRejectedValue(new Error('Network failure'));
    mockFetch(mock);
    const api = createFetch('https://api.example.com');
    const poll = api.poll<unknown>('https://api.example.com/jobs/1', {
      interval: 100,
    });

    const onError = vi.fn();
    poll.on('error', onError);
    poll.start();

    await vi.advanceTimersByTimeAsync(150);

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'Network failure' }));
  });
});

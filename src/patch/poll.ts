import { patch } from '../registry.js';
import type { FetchInstance } from '../types/instance.js';
import type { FetchOptions } from '../types/options.js';
import type { PollConfig, PollHelper, PollResult } from '../types/poll.js';

declare module '../types/instance.js' {
  interface FetchInstance {
    poll: <T>(url: string, config?: PollConfig & FetchOptions) => PollHelper<T>;
  }
}

interface PollHandlers<T> {
  data: (data: T) => void;
  done: (result: PollResult<T>) => void;
  error: (error: Error) => void;
  stop: () => void;
}

patch('poll', (api) => {
  api.poll = <T>(url: string, config?: PollConfig & FetchOptions) =>
    createPoll<T>(api as unknown as FetchInstance, url, config);
});

function createPoll<T>(instance: FetchInstance, url: string, config?: PollConfig & FetchOptions): PollHelper<T> {
  const {
    interval: configInterval,
    condition,
    maxAttempts = Infinity,
    totalTimeout = Infinity,
    ...fetchOptions
  } = config ?? ({} as PollConfig & FetchOptions);

  let _attempt = 0;
  let _polling = false;
  let _data: T | undefined;
  let _error: Error | undefined;
  let _timer: ReturnType<typeof setInterval> | undefined;
  let _timeoutTimer: ReturnType<typeof setTimeout> | undefined;
  // biome-ignore lint/suspicious/noExplicitAny: handler storage needs generic args
  const _handlers = new Map<string, Set<(...args: any[]) => void>>();

  function emit<K extends keyof PollHandlers<T>>(event: K, ...args: Parameters<PollHandlers<T>[K]>) {
    _handlers.get(event)?.forEach((h) => {
      h(...args);
    });
  }

  function on(event: 'data', handler: (data: T) => void): PollHelper<T>;
  function on(event: 'done', handler: (result: PollResult<T>) => void): PollHelper<T>;
  function on(event: 'error', handler: (error: Error) => void): PollHelper<T>;
  function on(event: 'stop', handler: () => void): PollHelper<T>;
  // biome-ignore lint/suspicious/noExplicitAny: impl signature wider than overloads
  function on(event: string, handler: (...args: any[]) => void): PollHelper<T> {
    let handlers = _handlers.get(event);
    if (!handlers) {
      handlers = new Set();
      _handlers.set(event, handlers);
    }
    handlers.add(handler);
    return helper;
  }

  async function next(): Promise<PollResult<T>> {
    _attempt++;
    const response = await instance.get(url, { ...fetchOptions });
    const data = (await response.json()) as T;
    _data = data;
    emit('data', data);

    const done = condition ? condition(data) : false;
    const result: PollResult<T> = { data, attempt: _attempt, done };
    if (done) {
      emit('done', result);
      cleanup();
    }
    return result;
  }

  async function tick() {
    if (!_polling) return;
    if (_attempt >= maxAttempts) {
      emit('done', { data: _data as T, attempt: _attempt, done: false });
      cleanup();
      return;
    }
    try {
      const result = await next();
      if (result.done) cleanup();
    } catch (err) {
      _error = err as Error;
      emit('error', err as Error);
    }
  }

  function start(interval?: number): PollHelper<T> {
    if (_polling) return helper;
    const ms = interval ?? configInterval ?? 2000;
    if (ms <= 0) throw new Error('Polling interval must be greater than 0');

    _polling = true;

    if (totalTimeout > 0 && totalTimeout !== Infinity) {
      _timeoutTimer = setTimeout(() => {
        _error = new Error('Polling timed out');
        emit('error', _error);
        cleanup();
      }, totalTimeout);
    }

    tick();
    _timer = setInterval(tick, ms);
    return helper;
  }

  function cleanup() {
    _polling = false;
    if (_timer != null) {
      clearInterval(_timer);
      _timer = undefined;
    }
    if (_timeoutTimer != null) {
      clearTimeout(_timeoutTimer);
      _timeoutTimer = undefined;
    }
  }

  function stop(): PollHelper<T> {
    cleanup();
    emit('stop');
    return helper;
  }

  const helper: PollHelper<T> = {
    next,
    start,
    stop,
    on,
    get state() {
      return {
        polling: _polling,
        attempt: _attempt,
        data: _data,
        error: _error,
      };
    },
  };

  return helper;
}

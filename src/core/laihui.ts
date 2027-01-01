import { AbortError, FetchError, getErrorCode, HTTPError, NetworkError } from '../errors/index.js';
import { applyPatches } from '../registry.js';
import type { FetchInstance, FetchResponse } from '../types/instance.js';
import type { Interpolate } from '../types/interpolate.js';
import type { HttpMethod } from '../types/method.js';
import type { Context, Middleware } from '../types/middleware.js';
import type { FetchMethodOptions, FetchOptions } from '../types/options.js';
import { mergeHeaders } from '../utils/mergeHeaders.js';
import { mergeSignals } from '../utils/signal.js';
import { compose } from './compose.js';
import { buildRequest } from './request.js';
import { createResponse } from './response.js';

export function laihui(baseURL = ''): FetchInstance {
  return create({ baseURL });
}

const ABSOLUTE_URL_PATTERN = /^(?:[a-zA-Z][a-zA-Z\d+\-.]*:|\/\/)/;

function resolveBaseURL(base?: string, override?: string): string | undefined {
  if (override === undefined) return base;
  if (override === '' || !base || ABSOLUTE_URL_PATTERN.test(override)) return override;
  return `${base.replace(/\/+$/, '')}/${override.replace(/^\/+/, '')}`;
}

function combineSignals(
  base?: AbortSignal | AbortSignal[],
  override?: AbortSignal | AbortSignal[],
): AbortSignal | AbortSignal[] | undefined {
  if (!base) return override;
  if (!override) return base;
  return mergeSignals([...(Array.isArray(base) ? base : [base]), ...(Array.isArray(override) ? override : [override])]);
}

function create(options: FetchOptions, initialMiddlewares: Middleware[] = []): FetchInstance {
  const middlewares: Middleware[] = [...initialMiddlewares];

  let _pipeline: ((ctx: Context) => Promise<void>) | undefined;
  const _interpolate: Interpolate = {
    JSON: {
      stringify: JSON.stringify,
      parse: JSON.parse,
    },
  };

  const fetchHandler = async (ctx: Context): Promise<void> => {
    if (ctx.request.bodyUsed) {
      throw new TypeError('Cannot execute fetch with a Request whose body has already been used');
    }
    try {
      ctx.response = await fetch(ctx.request);
    } catch (error) {
      if (error instanceof FetchError) {
        throw error;
      }
      if (
        ctx.request.signal.aborted ||
        (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError'))
      ) {
        const cause = error instanceof Error ? error : error !== undefined ? new Error(String(error)) : undefined;
        throw new AbortError(ctx.request, cause);
      }
      if (error instanceof TypeError) {
        throw new NetworkError(ctx.request, error, getErrorCode(error));
      }
      throw error;
    }
  };

  function pipe() {
    if (!_pipeline) {
      _pipeline = middlewares.length === 0 ? fetchHandler : compose([...middlewares, fetchHandler]);
    }
    return _pipeline;
  }

  async function execute(context: Context): Promise<Response> {
    await pipe()(context);

    const response = context.response;
    if (!response) {
      throw new FetchError('Middleware pipeline completed without producing a response', context.request);
    }

    if (!response.ok) {
      throw new HTTPError(`Response returned ${response.status}`, context.request, response);
    }

    return response;
  }

  function request(path: string, newOptions?: FetchMethodOptions, method?: HttpMethod): FetchResponse {
    const mergedOptions = {
      ...options,
      ...newOptions,
      path,
      method,
      headers: mergeHeaders(newOptions?.headers, options.headers),
      signal: combineSignals(options.signal, newOptions?.signal),
    };
    const initialRequest = buildRequest(mergedOptions, _interpolate.JSON.stringify);
    const context: Context = {
      request: initialRequest,
      state: {},
    };

    return createResponse(execute(context), _interpolate.JSON.parse, initialRequest);
  }

  function createMethod(method: HttpMethod) {
    return (path: string, options?: FetchMethodOptions) => request(path, options, method);
  }

  function use(middleware: Middleware): FetchInstance {
    if (typeof middleware !== 'function') {
      throw new TypeError('Middleware must be a function');
    }
    middlewares.push(middleware);
    _pipeline = undefined;
    return api;
  }

  function extend(opt: FetchOptions): FetchInstance {
    return create(
      {
        ...options,
        ...opt,
        baseURL: resolveBaseURL(options.baseURL, opt.baseURL),
        headers: mergeHeaders(opt.headers, options.headers),
        signal: combineSignals(options.signal, opt.signal),
      },
      middlewares,
    );
  }

  const api = {
    get: createMethod('GET'),
    post: createMethod('POST'),
    put: createMethod('PUT'),
    patch: createMethod('PATCH'),
    delete: createMethod('DELETE'),
    head: createMethod('HEAD'),
    options: createMethod('OPTIONS'),
    trace: createMethod('TRACE'),
    use,
    extend,
  } as FetchInstance;

  applyPatches(api);

  return api;
}

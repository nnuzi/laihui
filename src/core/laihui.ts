import { AbortError, getErrorCode, HTTPError, NetworkError } from '../errors/index.js';
import { applyPatches } from '../registry.js';
import type { FetchInstance, FetchResponse } from '../types/instance.js';
import type { HttpMethod } from '../types/method.js';
import type { Context, Middleware } from '../types/middleware.js';
import type { FetchMethodOptions, FetchOptions, JsonValue } from '../types/options.js';
import { mergeHeaders } from '../utils/mergeHeaders.js';
import { compose } from './compose.js';
import { buildRequest } from './request.js';
import { createResponse } from './response.js';

export function laihui(baseURL: string): FetchInstance {
  return create({ baseURL });
}

const noopNext = async () => {};

function create(options: FetchOptions): FetchInstance {
  const middlewares: Middleware[] = [];

  let _pipeline: ((ctx: Context) => Promise<void>) | undefined;
  const _interpolate: {
    JSON: {
      stringify?: (value: JsonValue) => string;
      parse?: (text: string) => unknown;
    };
  } = {
    JSON: {
      stringify: undefined,
      parse: undefined,
    },
  };

  const fetchHandler: Middleware = async (ctx) => {
    try {
      ctx.response = await fetch(ctx.request);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new AbortError(ctx.request, error);
      }
      if (error instanceof TypeError) {
        const cause = error instanceof Error ? error : undefined;
        throw new NetworkError(ctx.request, cause, getErrorCode(error));
      }
      throw error;
    }
  };

  function pipe() {
    if (!_pipeline) {
      if (middlewares.length === 0) {
        _pipeline = (ctx) => fetchHandler(ctx, noopNext);
      } else {
        _pipeline = compose([...middlewares, fetchHandler]);
      }
    }
    return _pipeline;
  }

  async function execute(request: Request): Promise<Response> {
    const context: Context = {
      request,
      state: {},
    };

    await pipe()(context);

    const response = context.response as Response;

    if (!response.ok) {
      throw new HTTPError(`Response returned ${response.status}`, request, response);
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
    };
    const request = buildRequest(mergedOptions, _interpolate.JSON.stringify);

    return createResponse(execute(request), _interpolate.JSON.parse);
  }

  function createMethod(method: HttpMethod) {
    return (path: string, options?: FetchMethodOptions) => request(path, options, method);
  }

  function use(middleware: Middleware): FetchInstance {
    middlewares.push(middleware);
    _pipeline = undefined;
    return api;
  }

  function extend(opt: FetchOptions): FetchInstance {
    const child = create({ ...options, ...opt });
    for (const mw of middlewares) {
      child.use(mw);
    }
    return child;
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

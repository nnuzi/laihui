import type { FetchBodyInit, FetchOptions, JsonValue, URLSearchParamsInit } from '../types/options.js';
import { paramsSerializer } from '../utils/paramsSerializer.js';
import { mergeSignals } from '../utils/signal.js';

export function buildRequest(options: FetchOptions, stringifyJson?: (value: JsonValue) => string): Request {
  const { baseURL, path, params, headers, json, body, signal, ...rest } = options;
  const bodyJson = json ?? true;
  const resolvedURL = buildURL(baseURL, path, params);
  const reqBody = buildBody(body, bodyJson, stringifyJson);
  const reqHeaders = buildHeaders(headers, body, bodyJson);

  const init: RequestInit = {
    headers: reqHeaders,
    body: reqBody,
    signal: mergeSignals(options.signal),
    ...rest,
  };

  if (reqBody instanceof ReadableStream) {
    (init as RequestInit & { duplex: 'half' }).duplex = 'half';
  }

  return new Request(resolvedURL, init);
}

function buildURL(baseURL?: string, path?: string, params?: URLSearchParamsInit): string {
  let result = baseURL && path ? baseURL + path : (path ?? baseURL ?? '');
  const query = paramsSerializer(params);
  if (query) result += query.startsWith('?') ? query : `?${query}`;
  return result;
}

function buildBody(
  body: JsonValue | BodyInit | null | undefined,
  json: boolean,
  stringifyJson: (value: JsonValue) => string = JSON.stringify,
): BodyInit | undefined {
  if (body == null) return undefined;
  if (json) return stringifyJson(body as JsonValue);
  return body as BodyInit;
}

function buildHeaders(headerInit?: HeadersInit, body?: FetchBodyInit, json?: boolean): HeadersInit | undefined {
  if (!body) return headerInit;

  const inferred = inferContentType(body, json);
  if (!inferred) {
    return headerInit;
  }

  const headers = new Headers(headerInit);
  if (!headers.has('Content-Type')) {
    headers.set(...inferred);
  }
  return headers;
}

function inferContentType(body: FetchBodyInit, json?: boolean): [string, string] | undefined {
  if (json) {
    return ['Content-Type', 'application/json;charset=UTF-8'];
  }
  if (body instanceof URLSearchParams) {
    return ['Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8'];
  }
  if (body instanceof Blob && body.type) {
    return ['Content-Type', body.type];
  }
  if (typeof body === 'string') {
    return ['Content-Type', 'text/plain;charset=UTF-8'];
  }
  return undefined;
}

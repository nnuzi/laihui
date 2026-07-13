import type { FetchBodyInit, FetchOptions, JsonValue, URLSearchParamsInit } from '../types/options.js';
import { paramsSerializer } from '../utils/paramsSerializer.js';
import { mergeSignals } from '../utils/signal.js';

export function buildRequest(options: FetchOptions, stringifyJson?: (value: JsonValue) => string): Request {
  const { baseURL, url, params, headers, json, body, signal, ...rest } = options;
  const resolvedURL = buildURL(baseURL, url, params);
  const reqBody = buildBody(body, json, stringifyJson);
  const reqHeaders = buildHeaders(headers, body, json);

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

function buildURL(baseURL?: string, url?: string, params?: URLSearchParamsInit): string {
  const resolved = url ?? '';
  let result: string;
  if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
    result = resolved;
  } else if (baseURL) {
    const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
    result = new URL(resolved, base).toString();
  } else {
    result = resolved;
  }

  if (params) {
    const query = paramsSerializer(params);
    if (query) {
      result += (result.includes('?') ? '&' : '?') + query;
    }
  }

  return result;
}

function buildBody(
  body: JsonValue | BodyInit | null | undefined,
  json: boolean = true,
  stringifyJson: (value: JsonValue) => string = JSON.stringify,
): BodyInit | undefined {
  if (body == null) return undefined;
  if (json) return stringifyJson(body as JsonValue);
  return body as BodyInit;
}

function buildHeaders(headerInit?: HeadersInit, body?: FetchBodyInit, json?: boolean): Headers {
  const headers = new Headers(headerInit);

  if (body) {
    let value: string | undefined;
    if (json ?? true) {
      value = 'application/json;charset=UTF-8';
    } else if (body instanceof URLSearchParams) {
      value = 'application/x-www-form-urlencoded;charset=UTF-8';
    } else if (body instanceof Blob) {
      value = body.type;
    } else if (typeof body === 'string') {
      value = 'text/plain;charset=UTF-8';
    }
    if (value && !headers.has('Content-Type')) {
      headers.set('Content-Type', value);
    }
  }

  return headers;
}

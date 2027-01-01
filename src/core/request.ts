import type { FetchBodyInit, FetchOptions, JsonValue, URLSearchParamsInit } from '../types/options.js';
import { paramsSerializer } from '../utils/paramsSerializer.js';
import { mergeSignals } from '../utils/signal.js';

const ABSOLUTE_URL_PATTERN = /^(?:[a-zA-Z][a-zA-Z\d+\-.]*:)?\/\//;
const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+\-.]*:/;

function isNonJsonBodyInit(body: unknown): body is Exclude<BodyInit, string> {
  if (typeof body !== 'object' || body === null) return false;
  if (typeof FormData !== 'undefined' && body instanceof FormData) return true;
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return true;
  if (typeof Blob !== 'undefined' && body instanceof Blob) return true;
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return true;
  if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) return true;
  return false;
}

export function buildRequest(options: FetchOptions, stringifyJson: (value: JsonValue) => string): Request {
  const { baseURL, path, params, headers, json, body, signal, ...rest } = options;
  const bodyJson = (json ?? true) && !isNonJsonBodyInit(body);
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
  let result: string;
  if (path?.startsWith('//') && baseURL && SCHEME_PATTERN.test(baseURL)) {
    result = new URL(path, baseURL).toString();
  } else if (path && ABSOLUTE_URL_PATTERN.test(path)) {
    result = path;
  } else if (baseURL && path) {
    result =
      path.startsWith('?') || path.startsWith('#')
        ? baseURL + path
        : `${baseURL.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  } else {
    result = path ?? baseURL ?? '';
  }

  const query = paramsSerializer(params);
  if (!query) return result;

  const normalizedQuery = query.startsWith('?') ? query.slice(1) : query;
  if (!normalizedQuery) return result;

  const hashIndex = result.indexOf('#');
  const base = hashIndex === -1 ? result : result.slice(0, hashIndex);
  const hash = hashIndex === -1 ? '' : result.slice(hashIndex);
  const separator = !base.includes('?') ? '?' : base.endsWith('?') || base.endsWith('&') ? '' : '&';

  return `${base}${separator}${normalizedQuery}${hash}`;
}

function buildBody(
  body: JsonValue | BodyInit | null | undefined,
  json: boolean,
  stringifyJson: (value: JsonValue) => string,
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

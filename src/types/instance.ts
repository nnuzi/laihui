import type { Middleware } from './middleware.js';
import type { FetchMethodOptions, FetchOptions } from './options.js';

export interface FetchResponse extends PromiseLike<Response> {
  json: <T = unknown>() => Promise<T>;
  text: () => Promise<string>;
  blob: () => Promise<Blob>;
  stream: () => Promise<ReadableStream<Uint8Array>>;
  bytes: () => Promise<Uint8Array>;
  clone: () => Promise<Response>;
}

export interface FetchInstance {
  get: (url: string, options?: FetchMethodOptions) => FetchResponse;
  post: (url: string, options?: FetchMethodOptions) => FetchResponse;
  put: (url: string, options?: FetchMethodOptions) => FetchResponse;
  patch: (url: string, options?: FetchMethodOptions) => FetchResponse;
  delete: (url: string, options?: FetchMethodOptions) => FetchResponse;
  head: (url: string, options?: FetchMethodOptions) => FetchResponse;
  options: (url: string, options?: FetchMethodOptions) => FetchResponse;
  trace: (url: string, options?: FetchMethodOptions) => FetchResponse;
  use: (middleware: Middleware) => FetchInstance;
  extend: (options: FetchOptions) => FetchInstance;
}

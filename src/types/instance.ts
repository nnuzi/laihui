import type { Middleware } from './middleware.js';
import type { FetchMethodOptions, FetchOptions } from './options.js';
import type { StandardSchemaV1 } from './standardSchema.js';

export interface FetchResponse extends PromiseLike<Response> {
  json<T = unknown>(): Promise<T>;
  json<S extends StandardSchemaV1>(schema: S): Promise<StandardSchemaV1.InferOutput<S>>;
  text(): Promise<string>;
  blob(): Promise<Blob>;
  stream(): Promise<ReadableStream<Uint8Array>>;
  bytes(): Promise<Uint8Array>;
  clone(): Promise<Response>;
}

export interface FetchInstance {
  get(path: string, options?: FetchMethodOptions): FetchResponse;
  post(path: string, options?: FetchMethodOptions): FetchResponse;
  put(path: string, options?: FetchMethodOptions): FetchResponse;
  patch(path: string, options?: FetchMethodOptions): FetchResponse;
  delete(path: string, options?: FetchMethodOptions): FetchResponse;
  head(path: string, options?: FetchMethodOptions): FetchResponse;
  options(path: string, options?: FetchMethodOptions): FetchResponse;
  trace(path: string, options?: FetchMethodOptions): FetchResponse;
  use(middleware: Middleware): FetchInstance;
  extend(options: FetchOptions): FetchInstance;
}

import type { FetchResponse } from '../types/instance.js';

class FetchResponseImpl implements FetchResponse {
  readonly #response: Promise<Response>;
  readonly #parseJson?: (text: string) => unknown;

  constructor(response: Promise<Response>, parseJson?: (text: string) => unknown) {
    this.#response = response;
    this.#parseJson = parseJson;
  }

  json<T = unknown>(): Promise<T> {
    return this.#response.then((r) =>
      this.#parseJson ? r.text().then((t) => this.#parseJson?.(t) as T) : (r.json() as Promise<T>),
    );
  }

  text(): Promise<string> {
    return this.#response.then((r) => r.text());
  }

  blob(): Promise<Blob> {
    return this.#response.then((r) => r.blob());
  }

  stream(): Promise<ReadableStream<Uint8Array>> {
    return this.#response.then((r) => r.body ?? new ReadableStream<Uint8Array>());
  }

  bytes(): Promise<Uint8Array> {
    return this.#response.then((r) => r.bytes());
  }

  clone(): Promise<Response> {
    return this.#response.then((r) => r.clone());
  }

  // biome-ignore lint/suspicious/noThenProperty: intentional thenable for await
  then<TResult1 = Response, TResult2 = never>(
    onfulfilled?: ((value: Response) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.#response.then(onfulfilled, onrejected);
  }
}

export function createResponse(response: Promise<Response>, parseJson?: (text: string) => unknown): FetchResponse {
  return new FetchResponseImpl(response, parseJson);
}

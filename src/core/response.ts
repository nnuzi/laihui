import { ValidationError } from '../errors/index.js';
import type { FetchResponse } from '../types/instance.js';
import type { StandardSchemaV1 } from '../types/standardSchema.js';
import { assertStandardSchema } from '../utils/standardSchema.js';

class FetchResponseImpl implements FetchResponse {
  readonly #response: Promise<Response>;
  readonly #parseJson: (text: string) => unknown;
  readonly #request: Request | (() => Request);

  constructor(response: Promise<Response>, parseJson: (text: string) => unknown, request: Request | (() => Request)) {
    this.#response = response;
    this.#parseJson = parseJson;
    this.#request = request;
  }

  json<T = unknown>(): Promise<T>;
  json<S extends StandardSchemaV1>(schema: S): Promise<StandardSchemaV1.InferOutput<S>>;
  json(schema?: StandardSchemaV1): Promise<unknown> {
    return this.#response.then(async (res) => {
      if (schema !== undefined) {
        assertStandardSchema(schema);
      }

      const text = await res.text();
      const parsed = text.trim() === '' ? undefined : this.#parseJson(text);

      if (schema === undefined) return parsed;

      const result = await schema['~standard'].validate(parsed);

      if (typeof result !== 'object' || result === null) {
        throw new TypeError('laihui: Standard Schema validate() must return a result object.');
      }

      if (result.issues !== undefined) {
        if (!Array.isArray(result.issues)) {
          throw new TypeError('laihui: Standard Schema validate() returned a non-array "issues" value.');
        }

        const request = typeof this.#request === 'function' ? this.#request() : this.#request;
        throw new ValidationError('Response validation failed', request, res, result.issues);
      }

      return result.value;
    });
  }

  text(): Promise<string> {
    return this.#response.then((r) => r.text());
  }

  blob(): Promise<Blob> {
    return this.#response.then((r) => r.blob());
  }

  stream(): Promise<ReadableStream<Uint8Array>> {
    return this.#response.then(
      (r) =>
        r.body ??
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.close();
          },
        }),
    );
  }

  bytes(): Promise<Uint8Array> {
    return this.#response.then(async (r) =>
      typeof r.bytes === 'function' ? r.bytes() : new Uint8Array(await r.arrayBuffer()),
    );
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

export function createResponse(
  response: Promise<Response>,
  parseJson: (text: string) => unknown,
  request: Request | (() => Request),
): FetchResponse {
  return new FetchResponseImpl(response, parseJson, request);
}

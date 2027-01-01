export type JsonPrimitive = string | number | boolean | null;

export interface JsonObject {
  [key: string]: JsonValue;
}

export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];

export type Optional<T> = T | undefined | null;

export type FetchMethodOptions = Omit<FetchOptions, 'method'>;

export type FetchBodyInit = JsonValue | BodyInit | null;

export type FetchOptions = Omit<RequestInit, 'signal' | 'body'> & {
  baseURL?: string;
  path?: string;
  params?: URLSearchParamsInit;
  json?: boolean;
  body?: FetchBodyInit;
  signal?: AbortSignal | AbortSignal[];
};

export type URLSearchParamsValue = string | number | boolean | null | undefined;

export type URLSearchParamsInit =
  | string
  | URLSearchParams
  | Iterable<[string, URLSearchParamsValue]>
  | Record<string, URLSearchParamsValue>;

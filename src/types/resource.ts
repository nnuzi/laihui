import type { FetchResponse } from './instance.js';

export interface ResourceConfig {
  buildPath?: (base: string, id: string | number) => string;
}

export interface Resource<T> {
  list(): FetchResponse;
  get(id: string | number): FetchResponse;
  create(body: Partial<T>): FetchResponse;
  update(id: string | number, body: Partial<T>): FetchResponse;
  remove(id: string | number): FetchResponse;
}

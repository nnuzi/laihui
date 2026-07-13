import { patch } from '../registry.js';
import type { FetchInstance, FetchResponse } from '../types/instance.js';
import type { Resource, ResourceConfig } from '../types/resource.js';

declare module '../types/instance.js' {
  interface FetchInstance {
    resource: <T>(baseUrl: string, config?: ResourceConfig) => Resource<T>;
  }
}

function createResource<T>(instance: FetchInstance, baseUrl: string, config?: ResourceConfig): Resource<T> {
  const buildPath = config?.buildPath ?? ((base: string, id: string | number) => `${base}/${id}`);
  return {
    list: (): FetchResponse => instance.get(baseUrl),
    get: (id: string | number): FetchResponse => instance.get(buildPath(baseUrl, id)),
    create: (body: Partial<T>): FetchResponse =>
      instance.post(baseUrl, {
        body: JSON.stringify(body),
        json: false,
      }),
    update: (id: string | number, body: Partial<T>): FetchResponse =>
      instance.put(buildPath(baseUrl, id), {
        body: JSON.stringify(body),
        json: false,
      }),
    remove: (id: string | number): FetchResponse => instance.delete(buildPath(baseUrl, id)),
  };
}

patch('resource', (api) => {
  api.resource = <T>(baseUrl: string, config?: ResourceConfig) =>
    createResource<T>(api as unknown as FetchInstance, baseUrl, config);
});

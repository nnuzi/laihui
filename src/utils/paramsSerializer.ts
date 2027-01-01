import type { URLSearchParamsInit, URLSearchParamsValue } from '../types/options.js';

export function paramsSerializer(params?: URLSearchParamsInit): string | undefined {
  if (!params) return undefined;
  if (typeof params === 'string') {
    return params;
  }
  if (params instanceof URLSearchParams) {
    return params.toString();
  }
  const usp = new URLSearchParams();
  if (Symbol.iterator in params) {
    for (const [key, value] of params as Iterable<[string, URLSearchParamsValue]>) {
      if (value !== undefined && value !== null) {
        usp.append(key, String(value));
      }
    }
  } else {
    for (const key of Object.keys(params)) {
      const value = (params as Record<string, URLSearchParamsValue>)[key];
      if (value !== undefined && value !== null) {
        usp.append(key, String(value));
      }
    }
  }
  return usp.toString();
}

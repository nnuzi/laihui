import type { URLSearchParamsInit } from '../types/options.js';

export function paramsSerializer(params?: URLSearchParamsInit): string | undefined {
  if (!params) return undefined;
  if (typeof params === 'string') {
    return params.startsWith('?') ? params.slice(1) : params;
  }
  if (params instanceof URLSearchParams) {
    return params.toString();
  }
  const usp = new URLSearchParams();
  if (Symbol.iterator in params) {
    for (const item of params as Iterable<[string, string | number | boolean]>) {
      usp.append(item[0], String(item[1]));
    }
  } else {
    for (const key of Object.keys(params)) {
      usp.append(key, String((params as Record<string, string | number | boolean>)[key]));
    }
  }
  return usp.toString();
}

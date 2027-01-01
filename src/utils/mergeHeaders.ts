export function mergeHeaders(headers?: HeadersInit, from?: HeadersInit): HeadersInit | undefined {
  if (!from) return headers;
  if (!headers) return from;

  const merged = new Headers(from);
  new Headers(headers).forEach((value, key) => {
    merged.set(key, value);
  });

  return merged;
}

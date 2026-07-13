export function mergeHeaders(headers?: HeadersInit, from?: HeadersInit): HeadersInit | undefined {
  if (!from) return headers;
  if (!headers) return from;

  const merged = new Headers(from);

  if (headers instanceof Headers) {
    for (const [key, value] of headers) {
      merged.set(key, value);
    }
  } else {
    const arrayLikedHeaders = Array.isArray(headers) ? headers : Object.entries(headers);
    for (const [key, value] of arrayLikedHeaders) {
      merged.set(key, value);
    }
  }

  return merged;
}

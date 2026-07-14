import { vi } from 'vitest';

export function mockResponse(overrides?: Partial<Response>): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    url: '',
    headers: new Headers({ 'content-type': 'application/json' }),
    redirected: false,
    type: 'default' as ResponseType,
    bodyUsed: false,
    json: () => Promise.resolve({}),
    text: () => Promise.resolve('{}'),
    blob: () => Promise.resolve(new Blob()),
    bytes: () => Promise.resolve(new Uint8Array()),
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
    formData: () => Promise.resolve(new FormData()),
    clone() {
      return mockResponse(overrides);
    },
    ...overrides,
  } as Response;
}

export function mockFetch(): ReturnType<typeof vi.fn>;
export function mockFetch(response: Partial<Response>): ReturnType<typeof vi.fn>;
export function mockFetch(impl: (req: Request) => Response | Promise<Response>): ReturnType<typeof vi.fn>;
export function mockFetch(arg?: unknown): ReturnType<typeof vi.fn> {
  let fn: ReturnType<typeof vi.fn>;
  if (typeof arg === 'function') {
    const mockFn = arg as ReturnType<typeof vi.fn> & { mock?: object };
    fn = mockFn.mock ? mockFn : vi.fn().mockImplementation(mockFn);
  } else if (arg !== undefined) {
    fn = vi.fn().mockResolvedValue(mockResponse(arg as Partial<Response>));
  } else {
    fn = vi.fn().mockResolvedValue(mockResponse());
  }
  globalThis.fetch = fn as unknown as typeof globalThis.fetch;
  return fn;
}

import { describe, expect, it, vi } from 'vitest';
import { createResponse } from '../../src/core/response.js';

describe('createResponse', () => {
  function mockResponse(overrides: Partial<Response> = {}): Response {
    const body =
      overrides.body ??
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"key":"value"}'));
          controller.close();
        },
      });

    return {
      body,
      clone: vi.fn().mockReturnThis(),
      json: vi.fn().mockResolvedValue({ key: 'value' }),
      text: vi.fn().mockResolvedValue('{"key":"value"}'),
      blob: vi.fn().mockResolvedValue(new Blob(['blob data'])),
      bytes: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
      ...overrides,
    } as unknown as Response;
  }

  it('.json() should return parsed JSON', async () => {
    const res = mockResponse();
    const fetchRes = createResponse(Promise.resolve(res), JSON.parse);
    const data = await fetchRes.json<{ key: string }>();
    expect(data).toEqual({ key: 'value' });
  });

  it('.text() should return text', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('hello world') });
    const fetchRes = createResponse(Promise.resolve(res));
    const text = await fetchRes.text();
    expect(text).toBe('hello world');
  });

  it('.stream() should return a ReadableStream', async () => {
    const res = mockResponse();
    const fetchRes = createResponse(Promise.resolve(res));
    const stream = await fetchRes.stream();
    expect(stream).toBeInstanceOf(ReadableStream);
  });

  it('.stream() should return a default ReadableStream when body is null', async () => {
    const res = mockResponse({ body: null });
    const fetchRes = createResponse(Promise.resolve(res));
    const stream = await fetchRes.stream();
    expect(stream).toBeInstanceOf(ReadableStream);
  });

  it('.bytes() should return Uint8Array', async () => {
    const res = mockResponse();
    const fetchRes = createResponse(Promise.resolve(res));
    const bytes = await fetchRes.bytes();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('then() should be thenable and return Response directly', async () => {
    const res = mockResponse();
    const fetchRes = createResponse(Promise.resolve(res));
    const result = await fetchRes;
    expect(result).toBe(res);
  });

  it('body methods should read the response directly without cloning', async () => {
    const res = mockResponse();
    const fetchRes = createResponse(Promise.resolve(res), JSON.parse);

    await fetchRes.json();
    await fetchRes.text();
    await fetchRes.stream();
    await fetchRes.bytes();

    expect(res.clone).not.toHaveBeenCalled();
    expect(res.text).toHaveBeenCalled();
    expect(res.bytes).toHaveBeenCalled();
  });

  it('.clone() should return a cloned Response for multiple reads', async () => {
    const res = mockResponse();
    const fetchRes = createResponse(Promise.resolve(res));

    const cloned = await fetchRes.clone();
    expect(res.clone).toHaveBeenCalledTimes(1);
    expect(cloned).toBe(res); // mock clone returns itself
  });

  it('.json() should use JSON.parse by default', async () => {
    const res = mockResponse();
    const fetchRes = createResponse(Promise.resolve(res), JSON.parse);
    await fetchRes.json();
    expect(res.text).toHaveBeenCalled();
  });

  it('.json() should use custom parseJson from response text', async () => {
    const res = mockResponse({
      text: vi.fn().mockResolvedValue('{"n":"9007199254740993"}'),
    });
    const parseJson = vi.fn((text: string) => JSON.parse(text, (_k, v) => (v === '9007199254740993' ? BigInt(v) : v)));
    const fetchRes = createResponse(Promise.resolve(res), parseJson);

    const data = await fetchRes.json<{ n: bigint }>();
    expect(parseJson).toHaveBeenCalledWith('{"n":"9007199254740993"}');
    expect(res.text).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(data.n).toBe(9007199254740993n);
  });

  it('.json() should propagate errors thrown by parseJson', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('not json') });
    const parseJson = vi.fn(() => {
      throw new SyntaxError('bad json');
    });
    const fetchRes = createResponse(Promise.resolve(res), parseJson);

    await expect(fetchRes.json()).rejects.toThrow('bad json');
  });

  it('parseJson should not affect .text()/.blob()', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('hello world') });
    const parseJson = vi.fn((t: string) => JSON.parse(t));
    const fetchRes = createResponse(Promise.resolve(res), parseJson);

    expect(await fetchRes.text()).toBe('hello world');
    expect(await fetchRes.blob()).toBeInstanceOf(Blob);
    expect(parseJson).not.toHaveBeenCalled();
  });
});

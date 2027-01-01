import { describe, expect, it, vi } from 'vitest';
import { createResponse } from '../../src/core/response.js';
import { ValidationError } from '../../src/errors/index.js';
import type { StandardSchemaV1 } from '../../src/types/standardSchema.js';

describe('createResponse', () => {
  const request = new Request('http://localhost/');

  function create(res: Response, parseJson: (text: string) => unknown = JSON.parse) {
    return createResponse(Promise.resolve(res), parseJson, request);
  }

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

  function fakeSchema(validate: StandardSchemaV1.Props<unknown, unknown>['validate']): StandardSchemaV1 {
    return {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate,
      },
    };
  }

  it('.json() should return parsed JSON', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    const data = await fetchRes.json<{ key: string }>();
    expect(data).toEqual({ key: 'value' });
  });

  it('.text() should return text', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('hello world') });
    const fetchRes = create(res);
    const text = await fetchRes.text();
    expect(text).toBe('hello world');
  });

  it('.stream() should return a ReadableStream', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    const stream = await fetchRes.stream();
    expect(stream).toBeInstanceOf(ReadableStream);
  });

  it('.stream() should return a closed ReadableStream when body is null', async () => {
    const res = mockResponse({ body: null });
    const fetchRes = create(res);
    const stream = await fetchRes.stream();
    expect(stream).toBeInstanceOf(ReadableStream);
    const reader = stream.getReader();
    await expect(reader.read()).resolves.toEqual({ done: true, value: undefined });
  });

  it('.bytes() should return Uint8Array', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    const bytes = await fetchRes.bytes();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('then() should be thenable and return Response directly', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    const result = await fetchRes;
    expect(result).toBe(res);
  });

  it('body methods should read the response directly without cloning', async () => {
    const res = mockResponse();
    const fetchRes = create(res);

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
    const fetchRes = create(res);

    const cloned = await fetchRes.clone();
    expect(res.clone).toHaveBeenCalledTimes(1);
    expect(cloned).toBe(res); // mock clone returns itself
  });

  it('.json() should use JSON.parse by default', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    await fetchRes.json();
    expect(res.text).toHaveBeenCalled();
  });

  it('.json() should use custom parseJson from response text', async () => {
    const res = mockResponse({
      text: vi.fn().mockResolvedValue('{"n":"9007199254740993"}'),
    });
    const parseJson = vi.fn((text: string) => JSON.parse(text, (_k, v) => (v === '9007199254740993' ? BigInt(v) : v)));
    const fetchRes = create(res, parseJson);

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
    const fetchRes = create(res, parseJson);

    await expect(fetchRes.json()).rejects.toThrow('bad json');
  });

  it('parseJson should not affect .text()/.blob()', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('hello world') });
    const parseJson = vi.fn((t: string) => JSON.parse(t));
    const fetchRes = create(res, parseJson);

    expect(await fetchRes.text()).toBe('hello world');
    expect(await fetchRes.blob()).toBeInstanceOf(Blob);
    expect(parseJson).not.toHaveBeenCalled();
  });

  it('.json(schema) should validate and return transformed output', async () => {
    const res = mockResponse();
    const schema = fakeSchema((value) => ({
      value: { ...(value as { key: string }), transformed: true },
    }));
    const fetchRes = create(res);

    const data = await fetchRes.json(schema);
    expect(data).toEqual({ key: 'value', transformed: true });
  });

  it('.json(schema) should support async validate()', async () => {
    const res = mockResponse();
    const schema = fakeSchema(async (value) => ({ value: { ...(value as object), async: true } }));
    const fetchRes = create(res);

    const data = await fetchRes.json(schema);
    expect(data).toEqual({ key: 'value', async: true });
  });

  it('.json(schema) should throw ValidationError with issues on failure', async () => {
    const res = mockResponse();
    const schema = fakeSchema(() => ({ issues: [{ message: 'key is required', path: ['key'] }] }));
    const fetchRes = create(res);

    const error = await fetchRes.json(schema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect(error).toBeInstanceOf(Error);

    const validationError = error as ValidationError;
    expect(validationError.issues).toEqual([{ message: 'key is required', path: ['key'] }]);
    expect(validationError.request).toBe(request);
    expect(validationError.response).toBe(res);
  });

  it('.json(schema) should treat empty issues array as failure', async () => {
    const res = mockResponse();
    const schema = fakeSchema(() => ({ issues: [] }));
    const fetchRes = create(res);

    await expect(fetchRes.json(schema)).rejects.toBeInstanceOf(ValidationError);
  });

  it('.json(schema) should propagate errors thrown by validate()', async () => {
    const res = mockResponse();
    const schema = fakeSchema(() => {
      throw new Error('validator exploded');
    });
    const fetchRes = create(res);

    await expect(fetchRes.json(schema)).rejects.toThrow('validator exploded');
  });

  it('.json(schema) should reject non-Standard-Schema values', async () => {
    const res = mockResponse();
    const fetchRes = create(res);

    await expect(fetchRes.json({} as unknown as StandardSchemaV1)).rejects.toThrow(TypeError);
    await expect(fetchRes.json({} as unknown as StandardSchemaV1)).rejects.toThrow(/~standard/);
  });

  it('.json(schema) should reject a "~standard" without validate()', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    const schema = { '~standard': {} } as unknown as StandardSchemaV1;

    await expect(fetchRes.json(schema)).rejects.toThrow(/validate\(\)/);
  });

  it('.json(schema) should reject a null "~standard"', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    const schema = { '~standard': null } as unknown as StandardSchemaV1;

    await expect(fetchRes.json(schema)).rejects.toThrow(/~standard/);
  });

  it('.json(schema) should not silently skip a null schema', async () => {
    const res = mockResponse();
    const fetchRes = create(res);

    await expect(fetchRes.json(null as unknown as StandardSchemaV1)).rejects.toThrow(TypeError);
  });

  it('.json(undefined) should behave like no schema', async () => {
    const res = mockResponse();
    const fetchRes = create(res);

    await expect(fetchRes.json(undefined)).resolves.toEqual({ key: 'value' });
  });

  it('.json(schema) should reject when validate() returns a non-object', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    const schema = {
      '~standard': { version: 1, vendor: 'test', validate: () => undefined },
    } as unknown as StandardSchemaV1;

    await expect(fetchRes.json(schema)).rejects.toThrow(/result object/);
  });

  it('.json(schema) should reject when issues is not an array', async () => {
    const res = mockResponse();
    const fetchRes = create(res);
    const schema = {
      '~standard': { version: 1, vendor: 'test', validate: () => ({ issues: 'nope' }) },
    } as unknown as StandardSchemaV1;

    await expect(fetchRes.json(schema)).rejects.toThrow(/non-array/);
  });

  it('.json(schema) should not validate when JSON parsing fails', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('not json') });
    const validate = vi.fn(() => ({ value: {} }));
    const schema = fakeSchema(validate);
    const fetchRes = create(res);

    await expect(fetchRes.json(schema)).rejects.toBeInstanceOf(SyntaxError);
    expect(validate).not.toHaveBeenCalled();
  });

  it('.json() should return undefined for empty body without calling parseJson', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('') });
    const parseJson = vi.fn((t: string) => JSON.parse(t));
    const fetchRes = create(res, parseJson);

    await expect(fetchRes.json()).resolves.toBeUndefined();
    expect(parseJson).not.toHaveBeenCalled();
  });

  it('.json(schema) should validate undefined for empty body', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('') });
    const validate = vi.fn((value: unknown) =>
      value === undefined ? { value: 'empty' } : { issues: [{ message: 'expected empty' }] },
    );
    const schema = fakeSchema(validate);
    const fetchRes = create(res);

    await expect(fetchRes.json(schema)).resolves.toBe('empty');
    expect(validate).toHaveBeenCalledWith(undefined);

    const rejectingSchema = fakeSchema(() => ({ issues: [{ message: 'value required' }] }));
    await expect(create(res).json(rejectingSchema)).rejects.toBeInstanceOf(ValidationError);
  });

  it('.json(schema) should reject invalid schema before reading response body', async () => {
    const text = vi.fn().mockResolvedValue('{"key":"value"}');
    const res = mockResponse({ text });
    const fetchRes = create(res);

    await expect(fetchRes.json({} as unknown as StandardSchemaV1)).rejects.toThrow(TypeError);
    expect(text).not.toHaveBeenCalled();
  });

  it('.json() should return undefined for whitespace-only body without calling parseJson', async () => {
    const res = mockResponse({ text: vi.fn().mockResolvedValue('  \r\n  ') });
    const parseJson = vi.fn((t: string) => JSON.parse(t));
    const fetchRes = create(res, parseJson);

    await expect(fetchRes.json()).resolves.toBeUndefined();
    expect(parseJson).not.toHaveBeenCalled();
  });

  it('.bytes() should fall back to arrayBuffer() when response.bytes is unavailable', async () => {
    const arrayBuffer = vi.fn().mockResolvedValue(new Uint8Array([4, 5, 6]).buffer);
    const res = mockResponse({
      bytes: undefined as unknown as Response['bytes'],
      arrayBuffer,
    });
    const fetchRes = create(res);

    await expect(fetchRes.bytes()).resolves.toEqual(new Uint8Array([4, 5, 6]));
    expect(arrayBuffer).toHaveBeenCalledTimes(1);
  });

  it('.json(schema) should resolve lazy request getter for ValidationError', async () => {
    const res = mockResponse();
    const updatedRequest = new Request('http://localhost/updated');
    const schema = fakeSchema(() => ({ issues: [{ message: 'invalid' }] }));
    const fetchRes = createResponse(Promise.resolve(res), JSON.parse, () => updatedRequest);

    const err = await fetchRes.json(schema).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).request).toBe(updatedRequest);
  });
});

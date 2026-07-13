import { describe, expect, it } from 'vitest';
import {
  AbortError,
  FetchError,
  getErrorCode,
  HTTPError,
  NetworkError,
  RetryError,
  TimeoutError,
} from '../../src/errors/index.js';

describe('FetchError', () => {
  it('should create error with request', () => {
    const request = new Request('https://example.com');
    const error = new FetchError('test', request);
    expect(error.message).toBe('test');
    expect(error.name).toBe('FetchError');
    expect(error.request).toBe(request);
  });
});

describe('HTTPError', () => {
  it('should include response', () => {
    const request = new Request('https://example.com');
    const response = new Response(null, { status: 404 });
    const error = new HTTPError('Not Found', request, response);
    expect(error.name).toBe('HTTPError');
    expect(error.response.status).toBe(404);
  });
});

describe('AbortError', () => {
  it('should have default message', () => {
    const request = new Request('https://example.com');
    const error = new AbortError(request);
    expect(error.name).toBe('AbortError');
    expect(error.message).toBe('The request was aborted');
  });
});

describe('TimeoutError', () => {
  it('should extend AbortError', () => {
    const request = new Request('https://example.com');
    const error = new TimeoutError(request);
    expect(error.name).toBe('TimeoutError');
    expect(error instanceof AbortError).toBe(true);
  });
});

describe('RetryError', () => {
  it('should include attempts count', () => {
    const request = new Request('https://example.com');
    const error = new RetryError(request, 3);
    expect(error.name).toBe('RetryError');
    expect(error.message).toContain('3 attempts');
    expect(error.attempts).toBe(3);
  });
});

describe('NetworkError', () => {
  it('should be created with request', () => {
    const request = new Request('https://example.com');
    const error = new NetworkError(request);
    expect(error.name).toBe('NetworkError');
    expect(error.message).toBe('Network request failed');
    expect(error.request).toBe(request);
  });

  it('should include a code string', () => {
    const request = new Request('https://example.com');
    const error = new NetworkError(request, undefined, 'ECONNREFUSED');
    expect(error.code).toBe('ECONNREFUSED');
  });

  it('should include a cause Error', () => {
    const request = new Request('https://example.com');
    const cause = new Error('socket hang up');
    const error = new NetworkError(request, cause);
    expect(error.cause).toBe(cause);
    expect(error.cause?.message).toBe('socket hang up');
  });

  it('should extend FetchError', () => {
    const request = new Request('https://example.com');
    const error = new NetworkError(request);
    expect(error instanceof FetchError).toBe(true);
  });
});

describe('getErrorCode', () => {
  it('should return undefined for null', () => {
    expect(getErrorCode(null)).toBeUndefined();
  });

  it('should return undefined for undefined', () => {
    expect(getErrorCode(undefined)).toBeUndefined();
  });

  it('should return the code from a plain error with code property', () => {
    const error = { code: 'ENOENT' };
    expect(getErrorCode(error)).toBe('ENOENT');
  });

  it('should recursively find code via cause chain', () => {
    const inner = { code: 'ETIMEDOUT' };
    const outer = { cause: inner };
    expect(getErrorCode(outer)).toBe('ETIMEDOUT');
  });

  it('should return undefined when no code in chain', () => {
    const inner = { cause: null };
    const outer = { cause: inner };
    expect(getErrorCode(outer)).toBeUndefined();
  });
});

import type { StandardSchemaV1 } from '../types/standardSchema.js';

export class FetchError extends Error {
  constructor(
    message: string,
    public request: Request,
    public response?: Response,
    override cause?: Error,
  ) {
    super(message, { cause });
    this.name = 'FetchError';
  }
}

export class HTTPError extends FetchError {
  constructor(
    message: string,
    request: Request,
    response: Response,
    override cause?: Error,
  ) {
    super(message, request, response, cause);
    this.name = 'HTTPError';
  }
}

export class AbortError extends FetchError {
  constructor(
    request: Request,
    override cause?: Error,
  ) {
    super('The request was aborted', request, undefined, cause);
    this.name = 'AbortError';
  }
}

export class NetworkError extends FetchError {
  constructor(
    request: Request,
    override cause?: Error,
    public code?: string,
  ) {
    super('Network request failed', request, undefined, cause);
    this.name = 'NetworkError';
  }
}

export class ValidationError extends FetchError {
  constructor(
    message: string,
    request: Request,
    response: Response,
    public readonly issues: ReadonlyArray<StandardSchemaV1.Issue>,
    cause?: Error,
  ) {
    super(message, request, response, cause);
    this.name = 'ValidationError';
  }
}

export function getErrorCode(error: unknown): string | undefined {
  const err = error as { code?: string; cause?: unknown } | undefined;
  if (!err) return undefined;
  if (err.code && typeof err.code === 'string') return err.code;
  return getErrorCode(err.cause);
}

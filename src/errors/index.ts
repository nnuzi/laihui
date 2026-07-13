export class FetchError extends Error {
  constructor(
    message: string,
    public request: Request,
    public override cause?: Error,
  ) {
    super(message);
    this.name = 'FetchError';
  }
}

export class HTTPError extends FetchError {
  constructor(
    message: string,
    request: Request,
    public response: Response,
  ) {
    super(message, request);
    this.name = 'HTTPError';
  }
}

export class AbortError extends FetchError {
  constructor(
    request: Request,
    override cause?: Error,
  ) {
    super('The request was aborted', request, cause);
    this.name = 'AbortError';
  }
}

export class TimeoutError extends AbortError {
  constructor(request: Request) {
    super(request);
    this.name = 'TimeoutError';
  }
}

export class RetryError extends FetchError {
  constructor(
    request: Request,
    public attempts: number,
    override cause?: Error,
  ) {
    super(`Retry failed after ${attempts} attempts`, request, cause);
    this.name = 'RetryError';
  }
}

export class NetworkError extends FetchError {
  constructor(
    request: Request,
    override cause?: Error,
    public code?: string,
  ) {
    super('Network request failed', request, cause);
    this.name = 'NetworkError';
  }
}

export function getErrorCode(error: unknown): string | undefined {
  const err = error as { code?: string; cause?: unknown } | undefined;
  if (!err) return undefined;
  if (err.code && typeof err.code === 'string') return err.code;
  return getErrorCode(err.cause);
}

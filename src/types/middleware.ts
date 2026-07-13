export interface Context {
  request: Request;
  response?: Response;
  state: Record<string, unknown>;
  error?: Error;
}

export type Middleware = (context: Context, next: () => Promise<void>) => Promise<void>;

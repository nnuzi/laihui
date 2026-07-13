import type { Middleware } from '../types/middleware.js';

export interface AuthOptions {
  getToken: () => string | null;
  refreshToken?: () => Promise<string>;
  applyToken?: (request: Request, token: string) => Request;
  shouldRefresh?: (response: Response) => boolean;
}

function defaultApplyToken(request: Request, token: string): Request {
  const headers = new Headers(request.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return new Request(request, { headers });
}

function defaultShouldRefresh(response: Response): boolean {
  return response.status === 401;
}

export function auth(options: AuthOptions): Middleware {
  const { getToken, refreshToken, applyToken = defaultApplyToken, shouldRefresh = defaultShouldRefresh } = options;

  let refreshInProgress: Promise<void> | undefined;

  async function acquireRefresh(): Promise<void> {
    if (!refreshInProgress) {
      refreshInProgress = (refreshToken as () => Promise<string>)().then(
        () => {
          refreshInProgress = undefined;
        },
        (err) => {
          refreshInProgress = undefined;
          throw err;
        },
      );
    }
    await refreshInProgress;
  }

  return async (ctx, next) => {
    const token = getToken();
    if (token) {
      ctx.request = applyToken(ctx.request, token);
    }

    const savedRequest = ctx.request.clone();

    await next();

    if (!refreshToken || !ctx.response) return;
    if (!shouldRefresh(ctx.response)) return;
    if (ctx.state.authRefreshed) return;
    ctx.state.authRefreshed = true;

    await acquireRefresh();

    const newToken = getToken();
    if (!newToken) return;

    ctx.request = applyToken(savedRequest, newToken);
    await next();
  };
}

import type { Context, Middleware } from '../types/middleware.js';

export function compose(middlewares: Middleware[]): (context: Context) => Promise<void> {
  return async (context: Context): Promise<void> => {
    const dispatch = async (i: number): Promise<void> => {
      const middleware = middlewares[i];
      if (!middleware) return;

      await middleware(context, () => dispatch(i + 1));
    };

    await dispatch(0);
  };
}

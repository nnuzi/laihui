import type { Context, Middleware } from '../types/middleware.js';

export function compose(middlewares: Middleware[]): (context: Context) => Promise<void> {
  return (context: Context): Promise<void> => {
    const dispatch = (i: number): Promise<void> => {
      const middleware = middlewares[i];
      if (!middleware) return Promise.resolve();

      try {
        return Promise.resolve(middleware(context, () => dispatch(i + 1)));
      } catch (error) {
        return Promise.reject(error);
      }
    };

    return dispatch(0);
  };
}

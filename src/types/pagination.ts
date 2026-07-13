export type PaginationMode = 'page' | 'cursor' | 'offset';

interface PaginationBase {
  size?: number;
  accumulate?: boolean;
  getTotal?: (response: unknown) => number;
  getItems?: (response: unknown) => unknown[];
}

export type PaginationConfig = PaginationBase &
  (
    | {
        mode?: 'page';
        getNextCursor?: never;
        getPreviousCursor?: never;
        paramNames?: {
          page?: string;
          size?: string;
        };
      }
    | {
        mode: 'cursor';
        getNextCursor: (response: unknown) => string | undefined;
        getPreviousCursor?: (response: unknown) => string | undefined;
        paramNames?: {
          cursor?: string;
          size?: string;
        };
      }
    | {
        mode?: 'offset';
        getNextCursor?: never;
        getPreviousCursor?: never;
        paramNames?: {
          offset?: string;
          limit?: string;
        };
      }
  );

export interface PaginationResult<T> {
  items: T[];
  total: number;
  next: boolean;
  prev: boolean;
  page: number;
  size: number;
  cursor?: string;
  previousCursor?: string;
}

export interface PaginationState<T> {
  currentPage: number;
  total: number;
  pages?: T[][];
  nextCursor?: string;
  previousCursor?: string;
}

export interface PaginationHelper<T> {
  next(): Promise<PaginationResult<T>>;
  prev(): Promise<PaginationResult<T>>;
  index(page: number): Promise<PaginationResult<T>>;
  reload(): Promise<PaginationResult<T>>;
  readonly state: PaginationState<T>;
}

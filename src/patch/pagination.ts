import { patch } from '../registry.js';
import type { FetchInstance } from '../types/instance.js';
import type { FetchOptions } from '../types/options.js';
import type { PaginationConfig, PaginationHelper, PaginationResult, PaginationState } from '../types/pagination.js';
import { paramsSerializer } from '../utils/paramsSerializer.js';

declare module '../types/instance.js' {
  interface FetchInstance {
    pagination: <T>(
      url: string,
      paginationConfig?: PaginationConfig,
      fetchOptions?: Omit<FetchOptions, 'method' | 'body'>,
    ) => PaginationHelper<T>;
  }
}

type RequiredParamNames = Record<'page' | 'size' | 'cursor' | 'offset' | 'limit', string>;

function createPagination<T>(
  instance: FetchInstance,
  url: string,
  paginationConfig?: PaginationConfig,
  fetchOptions?: Omit<FetchOptions, 'method' | 'body'>,
): PaginationHelper<T> {
  const {
    size: rawSize = 10,
    mode = 'page',
    accumulate,
    getNextCursor,
    getPreviousCursor,
    getTotal: getTotalConfig,
    getItems: getItemsConfig,
    paramNames: rawParamNames,
  } = paginationConfig ?? {};
  const size = Math.max(1, rawSize);
  const pn = rawParamNames as RequiredParamNames | undefined;
  const paramNames: RequiredParamNames = {
    page: pn?.page ?? 'page',
    size: pn?.size ?? 'size',
    cursor: pn?.cursor ?? 'after',
    offset: pn?.offset ?? 'offset',
    limit: pn?.limit ?? 'limit',
  };
  const getTotal: (body: Record<string, unknown>) => number = getTotalConfig ?? ((body) => Number(body.total ?? 0));
  const getItems: (body: Record<string, unknown>) => unknown[] = getItemsConfig ?? ((body) => (body.data ?? body) as unknown[]);

  let _page = 1;
  let _total = 0;
  let _nextCursor: string | undefined;
  let _prevCursor: string | undefined;
  let _currentCursor: string | undefined;
  let _inflight: Promise<PaginationResult<T>> | undefined;
  let _pages: T[][] = [];

  function buildPaginationParams(page: number, cursor?: string): string | undefined {
    const params: Record<string, string | number> = {};

    switch (mode) {
      case 'page': {
        params[paramNames.page] = page;
        params[paramNames.size] = size;
        break;
      }
      case 'cursor': {
        params[paramNames.size] = size;
        if (cursor != null) params[paramNames.cursor] = cursor;
        break;
      }
      case 'offset': {
        params[paramNames.offset] = (page - 1) * size;
        params[paramNames.limit] = size;
        break;
      }
    }

    return paramsSerializer(params);
  }

  function computeTotalPages(): number {
    return _total > 0 ? Math.ceil(_total / size) : 0;
  }

  async function load(page: number, cursor?: string): Promise<PaginationResult<T>> {
    const finalQuery = [paramsSerializer(fetchOptions?.params), buildPaginationParams(page, cursor)].filter(Boolean).join('&');

    const response = await instance.get(url, {
      ...fetchOptions,
      params: finalQuery,
    });
    const body = (await response.json()) as Record<string, unknown>;
    const items = getItems(body) as T[];

    _page = page;
    _currentCursor = cursor;
    _total = getTotal(body);

    if (mode === 'cursor') {
      const nextC = getNextCursor ? getNextCursor(body) : undefined;
      const prevC = getPreviousCursor ? getPreviousCursor(body) : undefined;
      _nextCursor = nextC ?? undefined;
      _prevCursor = prevC ?? undefined;
    }

    if (accumulate) {
      const pageIndex = page - 1;
      _pages[pageIndex] = items;
      _pages = _pages.slice(0, pageIndex + 1);
    }

    const totalPages = computeTotalPages();
    let hasNext: boolean;
    let hasPrev: boolean;

    switch (mode) {
      case 'page':
      case 'offset': {
        hasNext = _page < totalPages;
        hasPrev = _page > 1;
        break;
      }
      case 'cursor': {
        hasNext = _nextCursor != null;
        hasPrev = _prevCursor != null;
        break;
      }
    }

    return {
      items: accumulate ? (_pages.flat() as T[]) : items,
      total: _total,
      next: hasNext,
      prev: hasPrev,
      page: _page,
      size,
      ...(mode === 'cursor' && {
        cursor: _nextCursor,
        previousCursor: _prevCursor,
      }),
    } as PaginationResult<T>;
  }

  function request(page: number, cursor?: string): Promise<PaginationResult<T>> {
    if (_inflight) return _inflight;
    _inflight = load(page, cursor).finally(() => {
      _inflight = undefined;
    });
    return _inflight;
  }

  function nextPage(): Promise<PaginationResult<T>> {
    switch (mode) {
      case 'page':
      case 'offset': {
        return request(Math.min(computeTotalPages() || 1, _page + 1));
      }
      case 'cursor': {
        const nextPage = _nextCursor == null ? 1 : _page + 1;
        return request(nextPage, _nextCursor);
      }
    }
  }

  function prevPage(): Promise<PaginationResult<T>> {
    switch (mode) {
      case 'page':
      case 'offset': {
        return request(Math.max(1, _page - 1));
      }
      case 'cursor': {
        return request(Math.max(1, _page - 1), _prevCursor);
      }
    }
  }

  function indexPage(page: number): Promise<PaginationResult<T>> {
    if (mode === 'cursor') {
      throw new Error('index() is not supported in cursor mode');
    }
    return request(Math.max(1, page));
  }

  function reloadPage(): Promise<PaginationResult<T>> {
    return request(Math.max(1, _page), _currentCursor);
  }

  return {
    next: nextPage,
    prev: prevPage,
    index: indexPage,
    reload: reloadPage,
    get state() {
      const state: PaginationState<T> = {
        currentPage: _page,
        total: _total,
      };
      if (accumulate) state.pages = _pages;
      if (mode === 'cursor') {
        state.nextCursor = _nextCursor;
        state.previousCursor = _prevCursor;
      }
      return state;
    },
  };
}

patch('pagination', (api) => {
  api.pagination = <T>(
    url: string,
    paginationConfig?: PaginationConfig,
    fetchOptions?: Omit<FetchOptions, 'method' | 'body'>,
  ) => createPagination<T>(api as unknown as FetchInstance, url, paginationConfig, fetchOptions);
});

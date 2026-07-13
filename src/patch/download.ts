import { patch } from '../registry.js';
import type { FetchInstance } from '../types/instance.js';
import type { FetchOptions } from '../types/options.js';
import type { DownloadTask, ProgressData, TransferState, TransferStatus } from '../types/transfer.js';

declare module '../types/instance.js' {
  interface FetchInstance {
    download: (url: string, config?: DownloadConfig) => DownloadTask;
  }
}

export interface DownloadConfig extends Omit<FetchOptions, 'method' | 'body'> {
  onProgress?: (progress: ProgressData) => void;
}

interface DownloadHandlers {
  progress: (progress: ProgressData) => void;
  done: (result: Uint8Array | Blob) => void;
  error: (error: Error) => void;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  let size = 0;
  for (const chunk of chunks) size += chunk.length;
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function preferBlob(): boolean {
  return typeof window !== 'undefined' && typeof Blob !== 'undefined';
}

function parseTotalFromContentRange(value: string | null): number {
  if (!value) return 0;
  const match = value.match(/\/(\d+)\s*$/);
  return match ? Number(match[1]) : 0;
}

patch('download', (api) => {
  api.download = (url: string, config?: DownloadConfig) => createDownload(api as unknown as FetchInstance, url, config);
});

function createDownload(instance: FetchInstance, url: string, config?: DownloadConfig): DownloadTask {
  const { onProgress, headers: baseHeaders, ...fetchOptions } = config ?? {};

  let status: TransferStatus = 'idle';
  let transferred = 0;
  let total = 0;
  let validator: string | undefined;
  const chunks: Uint8Array[] = [];
  let controller: AbortController | undefined;

  const getStatus = (): TransferStatus => status;

  // biome-ignore lint/suspicious/noExplicitAny: handler storage needs generic args
  const handlers = new Map<string, Set<(...args: any[]) => void>>();

  function emit<K extends keyof DownloadHandlers>(event: K, ...args: Parameters<DownloadHandlers[K]>) {
    handlers.get(event)?.forEach((h) => {
      h(...args);
    });
  }

  let resolveResult!: (result: Uint8Array | Blob) => void;
  let rejectResult!: (error: Error) => void;
  const resultPromise = new Promise<Uint8Array | Blob>((resolve, reject) => {
    resolveResult = resolve;
    rejectResult = reject;
  });

  function finalize(): Uint8Array | Blob {
    const merged = concatChunks(chunks);
    return preferBlob() ? new Blob([merged as BlobPart]) : merged;
  }

  function reportProgress() {
    const percent = total ? transferred / total : 0;
    const data: ProgressData = { transferred, total, percent };
    onProgress?.(data);
    emit('progress', data);
  }

  async function run(resume: boolean): Promise<void> {
    status = 'active';
    controller = new AbortController();

    const headers = new Headers(baseHeaders);
    if (resume && transferred > 0) {
      headers.set('Range', `bytes=${transferred}-`);
      if (validator) headers.set('If-Range', validator);
    }

    try {
      const pending = instance.get(url, {
        ...fetchOptions,
        headers,
        signal: controller.signal,
      });
      const response = await pending;

      if (resume && response.status === 200) {
        chunks.length = 0;
        transferred = 0;
        total = Number(response.headers.get('Content-Length')) || 0;
      } else if (!resume) {
        validator = response.headers.get('ETag') ?? response.headers.get('Last-Modified') ?? undefined;
        total =
          Number(response.headers.get('Content-Length')) ||
          parseTotalFromContentRange(response.headers.get('Content-Range')) ||
          0;
      }

      const body = await pending.stream();
      const reader = body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          transferred += value.length;
          reportProgress();
        }
      }

      status = 'done';
      const result = finalize();
      emit('done', result);
      resolveResult(result);
    } catch (error) {
      if (getStatus() === 'paused') return;
      if (getStatus() === 'aborted') {
        rejectResult(error as Error);
        return;
      }
      status = 'error';
      emit('error', error as Error);
      rejectResult(error as Error);
    }
  }

  function on(event: 'progress', handler: (progress: ProgressData) => void): DownloadTask;
  function on(event: 'done', handler: (result: Uint8Array | Blob) => void): DownloadTask;
  function on(event: 'error', handler: (error: Error) => void): DownloadTask;
  // biome-ignore lint/suspicious/noExplicitAny: impl signature wider than overloads
  function on(event: string, handler: (...args: any[]) => void): DownloadTask {
    let set = handlers.get(event);
    if (!set) {
      set = new Set();
      handlers.set(event, set);
    }
    set.add(handler);
    return task;
  }

  function pause(): DownloadTask {
    if (status === 'active') {
      status = 'paused';
      controller?.abort();
    }
    return task;
  }

  function resume(): DownloadTask {
    if (status === 'paused') {
      void run(true);
    }
    return task;
  }

  function abort(): void {
    if (status === 'active' || status === 'paused') {
      status = 'aborted';
      controller?.abort();
    }
  }

  const task: DownloadTask = {
    on,
    pause,
    resume,
    abort,
    done: () => resultPromise,
    // biome-ignore lint/suspicious/noThenProperty: intentional thenable for await
    then: (onfulfilled, onrejected) => resultPromise.then(onfulfilled, onrejected),
    get state(): TransferState {
      return {
        status,
        transferred,
        total,
        percent: total ? transferred / total : 0,
      };
    },
  };

  void run(false);

  return task;
}

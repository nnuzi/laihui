import { patch } from '../../registry.js';
import type { FetchInstance, FetchResponse } from '../../types/instance.js';
import type { FetchOptions } from '../../types/options.js';
import type { ProgressData, TransferState, TransferStatus, UploadTask } from '../../types/transfer.js';

declare module '../../types/instance.js' {
  interface FetchInstance {
    upload: (url: string, file: Blob, config?: UploadConfig) => UploadTask;
  }
}

export interface UploadConfig extends Omit<FetchOptions, 'body' | 'method'> {
  onProgress?: (progress: ProgressData) => void;
  method?: 'POST' | 'PUT';
}

type ResolvedTransport = 'fetch-stream' | 'fetch-plain';

export function supportsRequestStreams(): boolean {
  let duplexAccessed = false;
  try {
    const request = new Request('http://localhost', {
      method: 'POST',
      // biome-ignore lint/suspicious/noExplicitAny: probing duplex getter support
      body: new ReadableStream() as any,
      get duplex() {
        duplexAccessed = true;
        return 'half';
      },
      // biome-ignore lint/suspicious/noExplicitAny: duplex is not in the RequestInit type
    } as any);
    return duplexAccessed && !request.headers.has('Content-Type');
  } catch {
    return false;
  }
}

function pickTransport(): ResolvedTransport {
  if (supportsRequestStreams()) return 'fetch-stream';
  console.warn(
    '[laihui] Upload progress unavailable: request streams are unsupported. ' + 'Falling back to a progress-less upload.',
  );
  return 'fetch-plain';
}

function createCountingStream(file: Blob, report: (chunkLength: number) => void): ReadableStream<Uint8Array> {
  const reader = file.stream().getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      report(value.length);
      controller.enqueue(value);
    },
    cancel(reason) {
      void reader.cancel(reason);
    },
  });
}

interface UploadHandlers {
  progress: (progress: ProgressData) => void;
  done: (result: Response) => void;
  error: (error: Error) => void;
}

patch('upload', (api) => {
  api.upload = (url: string, file: Blob, config?: UploadConfig) =>
    createUpload(api as unknown as FetchInstance, url, file, config);
});

function createUpload(instance: FetchInstance, url: string, file: Blob, config?: UploadConfig): UploadTask {
  const { onProgress, method = 'POST', headers: baseHeaders, ...fetchOptions } = config ?? {};
  const resolved = pickTransport();

  const total = file.size;
  let transferred = 0;
  let status: TransferStatus = 'active';
  const controller = new AbortController();
  const getStatus = (): TransferStatus => status;

  // biome-ignore lint/suspicious/noExplicitAny: handler storage needs generic args
  const handlers = new Map<string, Set<(...args: any[]) => void>>();

  function emit<K extends keyof UploadHandlers>(event: K, ...args: Parameters<UploadHandlers[K]>) {
    handlers.get(event)?.forEach((h) => {
      h(...args);
    });
  }

  function forwardProgress(data: ProgressData) {
    transferred = data.transferred;
    onProgress?.(data);
    emit('progress', data);
  }

  function reportChunk(chunkLength: number) {
    transferred += chunkLength;
    forwardProgress({ transferred, total, percent: total ? transferred / total : 0 });
  }

  let resolveResult!: (result: Response) => void;
  let rejectResult!: (error: Error) => void;
  const resultPromise = new Promise<Response>((resolve, reject) => {
    resolveResult = resolve;
    rejectResult = reject;
  });

  function callMethod(options: FetchOptions): FetchResponse {
    return method === 'PUT' ? instance.put(url, options) : instance.post(url, options);
  }

  async function send() {
    try {
      let response: Response;

      if (resolved === 'fetch-stream') {
        const stream = createCountingStream(file, reportChunk);
        response = await callMethod({
          ...fetchOptions,
          headers: baseHeaders,
          body: stream,
          signal: controller.signal,
          json: false,
        });
      } else {
        response = await callMethod({
          ...fetchOptions,
          headers: baseHeaders,
          body: file,
          signal: controller.signal,
          json: false,
        });
      }

      status = 'done';
      emit('done', response);
      resolveResult(response);
    } catch (error) {
      if (getStatus() === 'aborted') {
        rejectResult(error as Error);
        return;
      }
      status = 'error';
      emit('error', error as Error);
      rejectResult(error as Error);
    }
  }

  function on(event: 'progress', handler: (progress: ProgressData) => void): UploadTask;
  function on(event: 'done', handler: (result: Response) => void): UploadTask;
  function on(event: 'error', handler: (error: Error) => void): UploadTask;
  // biome-ignore lint/suspicious/noExplicitAny: impl signature wider than overloads
  function on(event: string, handler: (...args: any[]) => void): UploadTask {
    let set = handlers.get(event);
    if (!set) {
      set = new Set();
      handlers.set(event, set);
    }
    set.add(handler);
    return task;
  }

  function abort(): void {
    if (status === 'active') {
      status = 'aborted';
      controller.abort();
    }
  }

  const task: UploadTask = {
    on,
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

  void send();

  return task;
}

export interface ProgressData {
  transferred: number;
  total: number;
  percent: number;
}

export type TransferStatus = 'idle' | 'active' | 'paused' | 'done' | 'error' | 'aborted';

export interface TransferState {
  status: TransferStatus;
  transferred: number;
  total: number;
  percent: number;
}

export interface DownloadTask extends PromiseLike<Uint8Array | Blob> {
  on(event: 'progress', handler: (progress: ProgressData) => void): this;
  on(event: 'done', handler: (result: Uint8Array | Blob) => void): this;
  on(event: 'error', handler: (error: Error) => void): this;
  pause(): this;
  resume(): this;
  abort(): void;
  done(): Promise<Uint8Array | Blob>;
  readonly state: TransferState;
}

export interface UploadTask extends PromiseLike<Response> {
  on(event: 'progress', handler: (progress: ProgressData) => void): this;
  on(event: 'done', handler: (result: Response) => void): this;
  on(event: 'error', handler: (error: Error) => void): this;
  abort(): void;
  done(): Promise<Response>;
  readonly state: TransferState;
}

export interface PollConfig {
  interval?: number;
  condition?: (data: unknown) => boolean;
  maxAttempts?: number;
  totalTimeout?: number;
}

export interface PollResult<T> {
  data: T;
  attempt: number;
  done: boolean;
}

export interface PollHelper<T> {
  next(): Promise<PollResult<T>>;
  start(interval?: number): this;
  stop(): this;
  on(event: 'data', handler: (data: T) => void): this;
  on(event: 'done', handler: (result: PollResult<T>) => void): this;
  on(event: 'error', handler: (error: Error) => void): this;
  on(event: 'stop', handler: () => void): this;
  readonly state: {
    polling: boolean;
    attempt: number;
    data?: T;
    error?: Error;
  };
}

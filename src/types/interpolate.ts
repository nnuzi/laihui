import type { JsonValue } from './options.js';

export interface Interpolate {
  JSON: {
    stringify: (value: JsonValue) => string;
    parse: (text: string) => unknown;
  };
}

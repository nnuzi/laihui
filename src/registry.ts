import type { FetchInstance } from './types/instance.js';

type PatchFactory = (api: FetchInstance) => void;

const patches = new Map<string, PatchFactory>();

export function patch(name: string, fn: PatchFactory): void {
  patches.set(name, fn);
}

export function applyPatches(api: FetchInstance): void {
  for (const [, fn] of patches) {
    fn(api);
  }
}

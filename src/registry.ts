import type { FetchInstance } from './types/instance.js';

type PatchFactory = (api: FetchInstance) => void;

const patches = new Map<string, PatchFactory>();
const registeredInstances = new WeakSet<FetchInstance>();
const instanceRefs = new Set<WeakRef<FetchInstance>>();
const instanceCleanup = new FinalizationRegistry<WeakRef<FetchInstance>>((ref) => {
  instanceRefs.delete(ref);
});

export function patch(name: string, fn: PatchFactory): void {
  if (typeof fn !== 'function') {
    throw new TypeError('Patch factory must be a function');
  }
  if (patches.get(name) === fn) return;
  patches.set(name, fn);
  for (const ref of instanceRefs) {
    const api = ref.deref();
    if (api) {
      fn(api);
    } else {
      instanceRefs.delete(ref);
    }
  }
}

export function applyPatches(api: FetchInstance): void {
  if (registeredInstances.has(api)) return;
  registeredInstances.add(api);
  const ref = new WeakRef(api);
  instanceRefs.add(ref);
  instanceCleanup.register(api, ref);
  for (const fn of patches.values()) {
    fn(api);
  }
}

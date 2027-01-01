import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FetchInstance } from '../../src/types/instance.js';

type PatchedInstance = FetchInstance & {
  lateMethod?: () => string;
};

describe('registry', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('should retroactively apply late-registered patches to existing laihui() and extend() instances', async () => {
    const { laihui } = await import('../../src/core/laihui.js');
    const { patch } = await import('../../src/registry.js');

    const parent = laihui('https://api.example.com') as PatchedInstance;
    const child = parent.extend({ headers: { 'X-Child': '1' } }) as PatchedInstance;

    expect(parent.lateMethod).toBeUndefined();
    expect(child.lateMethod).toBeUndefined();

    patch('late-test', (api) => {
      (api as PatchedInstance).lateMethod = () => 'patched';
    });

    expect(parent.lateMethod?.()).toBe('patched');
    expect(child.lateMethod?.()).toBe('patched');

    const createdAfter = laihui('https://api.example.com') as PatchedInstance;
    expect(createdAfter.lateMethod?.()).toBe('patched');
  });

  it('should overwrite previously registered patch with the same name on existing and new instances', async () => {
    const { laihui } = await import('../../src/core/laihui.js');
    const { patch } = await import('../../src/registry.js');

    const existing = laihui('https://api.example.com') as PatchedInstance;

    patch('versioned', (api) => {
      (api as PatchedInstance).lateMethod = () => 'v1';
    });
    expect(existing.lateMethod?.()).toBe('v1');

    patch('versioned', (api) => {
      (api as PatchedInstance).lateMethod = () => 'v2';
    });
    expect(existing.lateMethod?.()).toBe('v2');

    const createdAfter = laihui('https://api.example.com') as PatchedInstance;
    expect(createdAfter.lateMethod?.()).toBe('v2');
  });

  it('should make applyPatches() idempotent for the same instance', async () => {
    const { applyPatches, patch } = await import('../../src/registry.js');

    const factory = vi.fn();
    patch('count-once', factory);

    const api = {} as FetchInstance;
    applyPatches(api);
    applyPatches(api);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(factory).toHaveBeenCalledWith(api);
  });
});

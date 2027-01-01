import { describe, expect, it, vi } from 'vitest';
import { mergeSignals } from '../../src/utils/signal.js';

describe('mergeSignals', () => {
  it('returns undefined for undefined input', () => {
    expect(mergeSignals(undefined)).toBeUndefined();
  });

  it('returns the same signal for a single AbortSignal', () => {
    const controller = new AbortController();
    const signal = controller.signal;
    expect(mergeSignals(signal)).toBe(signal);
  });

  it('returns that signal for an array with one signal', () => {
    const controller = new AbortController();
    const signal = controller.signal;
    expect(mergeSignals([signal])).toBe(signal);
  });

  it('returns an AbortSignal from AbortSignal.any for multiple signals', () => {
    const controller1 = new AbortController();
    const controller2 = new AbortController();
    const signal1 = controller1.signal;
    const signal2 = controller2.signal;

    const spy = vi.spyOn(AbortSignal, 'any');

    const result = mergeSignals([signal1, signal2]);
    expect(result).toBeInstanceOf(AbortSignal);
    expect(spy).toHaveBeenCalledWith([signal1, signal2]);

    spy.mockRestore();
  });

  it('returns undefined for an empty array', () => {
    expect(mergeSignals([])).toBeUndefined();
  });

  it('deduplicates identical AbortSignal references', () => {
    const controller = new AbortController();
    const signal = controller.signal;
    const spy = vi.spyOn(AbortSignal, 'any');

    expect(mergeSignals([signal, signal])).toBe(signal);
    expect(spy).not.toHaveBeenCalled();

    spy.mockRestore();
  });
});

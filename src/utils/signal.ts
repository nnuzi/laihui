export function mergeSignals(signal: AbortSignal | AbortSignal[] | undefined): AbortSignal | undefined {
  if (signal == null) return undefined;
  if (Array.isArray(signal)) {
    const valid = Array.from(new Set(signal.filter((s): s is AbortSignal => s != null)));
    if (valid.length <= 1) return valid[0] ?? undefined;
    return AbortSignal.any(valid);
  }
  return signal;
}

import type { StandardSchemaV1 } from '../types/standardSchema.js';

export function assertStandardSchema(value: unknown): asserts value is StandardSchemaV1 {
  const std = (value as { '~standard'?: unknown } | null | undefined)?.['~standard'];

  if (typeof std !== 'object' || std === null) {
    throw new TypeError(
      'laihui: .json(schema) expected a Standard Schema v1 compatible object, but it has no "~standard" property. ' +
        'Make sure you passed the schema itself (not its value or type) and that your validation library supports Standard Schema.',
    );
  }

  if (typeof (std as { validate?: unknown }).validate !== 'function') {
    throw new TypeError(
      'laihui: .json(schema) received a "~standard" object without a validate() function. ' +
        'Your validation library may be outdated or not Standard Schema compatible.',
    );
  }
}

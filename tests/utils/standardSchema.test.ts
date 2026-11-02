import { describe, expect, it } from 'vitest';
import { assertStandardSchema } from '../../src/utils/standardSchema.js';

describe('assertStandardSchema', () => {
  it('should accept a Standard Schema compatible object', () => {
    const schema = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: () => ({ value: 'ok' }),
      },
    };

    expect(() => assertStandardSchema(schema)).not.toThrow();
  });

  it('should reject null, undefined and primitives', () => {
    expect(() => assertStandardSchema(null)).toThrow(TypeError);
    expect(() => assertStandardSchema(undefined)).toThrow(TypeError);
    expect(() => assertStandardSchema('schema')).toThrow(TypeError);
    expect(() => assertStandardSchema(1)).toThrow(TypeError);
  });

  it('should reject an object without "~standard"', () => {
    expect(() => assertStandardSchema({})).toThrow(/"~standard"/);
  });

  it('should reject a non-object "~standard"', () => {
    expect(() => assertStandardSchema({ '~standard': null })).toThrow(/"~standard"/);
    expect(() => assertStandardSchema({ '~standard': 'x' })).toThrow(/"~standard"/);
  });

  it('should reject a "~standard" without validate()', () => {
    expect(() => assertStandardSchema({ '~standard': {} })).toThrow(/validate\(\)/);
    expect(() => assertStandardSchema({ '~standard': { validate: 'x' } })).toThrow(/validate\(\)/);
  });
});

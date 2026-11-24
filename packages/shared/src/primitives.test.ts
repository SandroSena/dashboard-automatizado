import { describe, expect, it } from 'vitest';
import { centsSchema, isoDateSchema, positiveCentsSchema } from './primitives.js';

describe('primitives', () => {
  it('aceita centavos inteiros e rejeita float', () => {
    expect(centsSchema.safeParse(4500).success).toBe(true);
    expect(centsSchema.safeParse(45.5).success).toBe(false);
  });

  it('exige valor positivo', () => {
    expect(positiveCentsSchema.safeParse(0).success).toBe(false);
  });

  it('valida data ISO', () => {
    expect(isoDateSchema.safeParse('2026-11-24').success).toBe(true);
    expect(isoDateSchema.safeParse('24/11/2026').success).toBe(false);
  });
});

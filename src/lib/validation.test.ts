import { describe, expect, it } from 'vitest';
import { normalizePhone, PHONE_RE } from './validation';

describe('normalizePhone', () => {
  it('extracts the last 10 digits from raw 10-digit number', () => {
    expect(normalizePhone('9876543210')).toBe('9876543210');
  });

  it('normalizes numbers with country code and spaces (+91 98765 43210)', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('9876543210');
  });

  it('normalizes numbers with 0 prefix', () => {
    expect(normalizePhone('09876543210')).toBe('9876543210');
  });

  it('normalizes formatted numbers with dashes and brackets', () => {
    expect(normalizePhone('+91 (987) 654-3210')).toBe('9876543210');
  });

  it('handles empty or short numbers gracefully', () => {
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone('12345')).toBe('12345');
  });

  it('matches formatted and unformatted versions of same phone', () => {
    const raw = '9876543210';
    const formatted = '+91 98765 43210';
    expect(normalizePhone(raw)).toBe(normalizePhone(formatted));
  });
});

describe('PHONE_RE', () => {
  it('accepts valid formats', () => {
    expect(PHONE_RE.test('9876543210')).toBe(true);
    expect(PHONE_RE.test('+91 9876543210')).toBe(true);
    expect(PHONE_RE.test('+91 98765 43210')).toBe(true);
  });

  it('rejects letters and symbols', () => {
    expect(PHONE_RE.test('98765abcde')).toBe(false);
    expect(PHONE_RE.test('98765-43210')).toBe(false);
  });
});


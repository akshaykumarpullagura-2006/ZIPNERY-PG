import { describe, expect, it } from 'vitest';
import { formatResidentCode, registerResidents } from './residentCode';

describe('formatResidentCode', () => {
  it('returns sequential codes for pre-seeded residents in order', () => {
    // Resident #1
    expect(formatResidentCode({ id: '2701fafb-a7bf-4dd3-95c5-d71a2cb8d2dd' })).toBe('RES-000001');
    // Resident #2 (akshay, previously RES-23633C)
    expect(formatResidentCode({ id: '23633c23-043c-4cf3-be18-1b66eb1ec244' })).toBe('RES-000002');
    // Resident #3
    expect(formatResidentCode({ id: '5a97245b-20f3-46e7-a96e-245573b6917c' })).toBe('RES-000003');
    // Resident #4
    expect(formatResidentCode({ id: '601c489b-0f68-4e2c-ae82-7fbda5d3e60d' })).toBe('RES-000004');
    // Resident #5
    expect(formatResidentCode({ id: 'b58144b4-6148-4665-95ce-cdf8d20eaf5e' })).toBe('RES-000005');
  });

  it('preserves existing sequential resident_code from database if present', () => {
    expect(formatResidentCode({ resident_code: 'RES-000099' })).toBe('RES-000099');
  });

  it('assigns next sequential code for newly registered residents in order', () => {
    const newIdA = 'a0000000-0000-0000-0000-000000000001';
    const newIdB = 'a0000000-0000-0000-0000-000000000002';
    registerResidents([
      { id: newIdA, created_at: '2026-11-10T10:00:00Z' },
      { id: newIdB, created_at: '2026-11-10T11:00:00Z' },
    ]);
    expect(formatResidentCode({ id: newIdA })).toBe('RES-000006');
    expect(formatResidentCode({ id: newIdB })).toBe('RES-000007');
  });

  it('handles null and undefined gracefully', () => {
    expect(formatResidentCode(null)).toBe('RES-000001');
    expect(formatResidentCode({})).toBe('RES-000001');
  });
});


import { describe, expect, it } from 'vitest';
import {
  normalizeSurname,
  normalizeTripName,
  trimTripName,
  validateTripName,
} from '../../src/trips/tripNames.js';

describe('tripNames validation', () => {
  it('F2.AC2 blank and over-100-character trip names are rejected with the specified messages', () => {
    expect(validateTripName('')).toEqual({ ok: false, message: 'Enter a trip name' });
    expect(validateTripName('   \t  ')).toEqual({ ok: false, message: 'Enter a trip name' });
    expect(validateTripName(undefined)).toEqual({ ok: false, message: 'Enter a trip name' });
    expect(validateTripName(null)).toEqual({ ok: false, message: 'Enter a trip name' });

    const tooLong = 'a'.repeat(101);
    expect(validateTripName(tooLong)).toEqual({
      ok: false,
      message: 'Trip names must be 100 characters or fewer',
    });
    // Over-length is measured after trimming, so padding does not count.
    expect(validateTripName(`  ${'a'.repeat(101)}  `)).toEqual({
      ok: false,
      message: 'Trip names must be 100 characters or fewer',
    });
  });

  it('F2.AC2 names of 1 to 100 characters are accepted after trimming', () => {
    expect(validateTripName('A')).toEqual({ ok: true, name: 'A' });
    expect(validateTripName('  Lisbon 2027  ')).toEqual({ ok: true, name: 'Lisbon 2027' });
    expect(validateTripName('a'.repeat(100))).toEqual({ ok: true, name: 'a'.repeat(100) });
    expect(validateTripName(`  ${'a'.repeat(100)}  `)).toEqual({ ok: true, name: 'a'.repeat(100) });
  });

  it('F2.AC2 counts characters rather than UTF-16 units', () => {
    const hundredEmoji = '\u{1F30D}'.repeat(100);
    expect(validateTripName(hundredEmoji)).toEqual({ ok: true, name: hundredEmoji });
    expect(validateTripName(`${hundredEmoji}x`)).toEqual({
      ok: false,
      message: 'Trip names must be 100 characters or fewer',
    });
  });
});

describe('tripNames normalization', () => {
  it('F2.AC2 trimming removes surrounding whitespace only', () => {
    expect(trimTripName('  Paris  ')).toBe('Paris');
    expect(trimTripName('Paris Trip')).toBe('Paris Trip');
  });

  it('F2.AC2 trip names differing only by case or surrounding whitespace normalize equal', () => {
    expect(normalizeTripName('  Lisbon Trip ')).toBe('lisbon trip');
    expect(normalizeTripName('LISBON TRIP')).toBe(normalizeTripName('lisbon trip'));
  });

  it('F2.AC2 surnames normalize by trimming and lowercasing', () => {
    expect(normalizeSurname('  Smith ')).toBe('smith');
    expect(normalizeSurname('SMITH')).toBe('smith');
    expect(normalizeSurname(undefined)).toBe('');
  });
});

import { isDateFormat, serialToIso } from './excel-dates';

describe('isDateFormat', () => {
  it.each([
    [14, undefined, true],
    [0, undefined, false],
    [164, 'yyyy-mm-dd', true],
    [164, '[h]:mm', true],
    [164, '0.00', false],
    [164, '#,##0 "days"', false],
    [164, '[Red]0.0', false],
    [164, 'General', false],
  ])('format %d %j is a date: %s', (id, code, expected) => {
    expect(isDateFormat(id, code)).toBe(expected);
  });
});

describe('serialToIso', () => {
  it.each([
    [1, false, '1900-01-01'],
    [59, false, '1900-02-28'],
    [61, false, '1900-03-01'],
    [45292, false, '2024-01-01'],
    [45292.5, false, '2024-01-01 12:00'],
    [0.25, false, '06:00'],
    [0, true, '00:00'],
    [1, true, '1904-01-02'],
  ])('serial %d (1904: %s) is %s', (serial, date1904, expected) => {
    expect(serialToIso(serial, date1904)).toBe(expected);
  });
});

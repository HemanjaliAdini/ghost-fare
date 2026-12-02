import { describe, expect, it } from 'vitest';
import { parseGoldenReport, parseTestSummary } from '../src/lib/facts.js';

describe('parseTestSummary', () => {
  it('reads passed and files', () => {
    expect(parseTestSummary('{"passed":120,"files":14}')).toEqual({ passed: 120, files: 14 });
  });
  it('rejects bad input', () => {
    expect(parseTestSummary('nope')).toBeNull();
    expect(parseTestSummary('{"passed":0,"files":3}')).toBeNull();
    expect(parseTestSummary('{"passed":"5","files":3}')).toBeNull();
    expect(parseTestSummary('{}')).toBeNull();
  });
});

describe('parseGoldenReport', () => {
  it('reads the found line', () => {
    expect(parseGoldenReport('x\n\nFound 31 of 31 expected ghost checks.\n')).toEqual({ found: 31, expected: 31 });
  });
  it('rejects a missing or impossible line', () => {
    expect(parseGoldenReport('nothing here')).toBeNull();
    expect(parseGoldenReport('Found 5 of 3 expected ghost checks')).toBeNull();
    expect(parseGoldenReport('Found 0 of 0 expected ghost checks')).toBeNull();
  });
});

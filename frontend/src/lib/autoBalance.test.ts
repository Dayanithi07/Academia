import { describe, expect, it } from 'vitest';
import { equalWeights, toWeightages, validateWeights, weightsTotal } from './autoBalance';

describe('autoBalance', () => {
  it('splits equally and always totals 100', () => {
    expect(equalWeights(['a', 'b', 'c'])).toEqual({ a: '34', b: '33', c: '33' });
    expect(weightsTotal(equalWeights(['a', 'b', 'c', 'd', 'e', 'f', 'g']))).toBe(100);
    expect(equalWeights([])).toEqual({});
  });
  it('validates marks and the 100 percent total', () => {
    expect(validateWeights({ a: '50', b: '50' }, 20)).toBeNull();
    expect(validateWeights({ a: '50', b: '40' }, 20)).toMatch(/total 90%/);
    expect(validateWeights({ a: '50', b: '50' }, 0)).toMatch(/Target marks must be at least 10/);
    expect(validateWeights({ a: '50', b: '50' }, 9)).toMatch(/Target marks must be at least 10/);
    expect(validateWeights({ a: '', b: '100' }, 10)).toMatch(/between 0 and 100/);
    expect(validateWeights({}, 10)).toMatch(/no chapters/);
  });
  it('omits zero-weight chapters from the payload', () => {
    expect(toWeightages({ a: '0', b: '100' })).toEqual([{ chapter: 'b', weight_percent: 100 }]);
  });
});

import { describeShortfalls } from './autoBalance';
describe('describeShortfalls', () => {
  it('handles strings, objects and maps', () => {
    expect(describeShortfalls(['x'])).toEqual(['x']);
    expect(describeShortfalls([{ chapter: 'Optics', target_marks: 10, assembled_marks: 6 }])).toEqual(['Optics: short by 4 marks']);
    expect(describeShortfalls({ Optics: 3 })).toEqual(['Optics: short by 3 marks']);
    expect(describeShortfalls(undefined)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { integrityText } from './ExamInstructionsPage';

describe('integrityText', () => {
  it('states auto-submit with the limit', () => {
    expect(integrityText('auto_submit', 2)).toMatch(/submitted automatically after 2/);
  });
  it('states warn policy', () => {
    expect(integrityText('warn', 5)).toMatch(/warning .* up to 5/);
  });
  it('falls back to generic wording with the default limit', () => {
    expect(integrityText(undefined, undefined)).toMatch(/default limit is 3/);
  });
});

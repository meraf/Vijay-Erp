import { describe, expect, it } from 'vitest';
import { checkNetWeight, checkWeightPlausible, needsVerification, normalizePlate, platesAgree, rankPlateCandidates } from '.';

describe('plates', () => {
  it('fixes confusables only where the shape demands', () => {
    expect(normalizePlate('mh-12 ab l234').value).toBe('MH12ABL234');
    expect(normalizePlate('MH I2 A8 12O4')).toEqual({ value: 'MH12AB1204', patternId: 'in_state', corrections: 3 });
    expect(normalizePlate('XO7').value).toBe('XO7');
  });
  it('ranks and compares', () => {
    expect(rankPlateCandidates([{ text: '??', confidence: 0.9 }, { text: 'MH12AB1234', confidence: 0.8 }])[0]?.value).toBe('MH12AB1234');
    expect(platesAgree('MH12AB1234', 'MH 12 AB 1235', 0.15)).toBe(true);
    expect(platesAgree('', '', 1)).toBe(false);
  });
});
describe('checks', () => {
  it('flags weights and low confidence', () => {
    expect(checkWeightPlausible('500', { min: '100', max: '80000' }).ok).toBe(true);
    expect(checkNetWeight('-1')).toMatchObject({ code: 'net_negative' });
    expect(needsVerification({ kind: 'weight', confidence: 0.5, value: '1' }, { plate: 0.8, weight: 0.9 })).toBe(true);
  });
});

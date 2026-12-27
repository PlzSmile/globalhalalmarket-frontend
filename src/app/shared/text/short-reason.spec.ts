import { describe, expect, it } from 'vitest';
import { shortReason } from './short-reason';

describe('shortReason', () => {
  it('keeps the problem and leaves out the advice, in new and older texts', () => {
    expect(shortReason('Lamb stock · Acme Ltd.: no approved certificate. If you no longer buy from this supplier, remove them from the ingredient')).toBe('Lamb stock · Acme Ltd.: no approved certificate');
    expect(shortReason('Lamb stock \u2014 Acme: no approved certificate \u2014 if you no longer buy from this supplier, unlink them')).toBe('Lamb stock \u2014 Acme: no approved certificate');
    expect(shortReason('Belhalal LLC: not listed by BPJPH (Indonesia)')).toBe('Belhalal LLC: not listed by BPJPH (Indonesia)');
  });
});

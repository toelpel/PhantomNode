import { describe, it, expect } from 'vitest';
import { resolveIsMobile, MOBILE_MAX_WIDTH } from './useIsMobile';

describe('resolveIsMobile', () => {
  it('treats a coarse pointer as mobile regardless of width (phones + tablets)', () => {
    expect(resolveIsMobile({ coarsePointer: true, width: 375 })).toBe(true);
    // A wide touch tablet is still mobile — the pointer is the primary signal.
    expect(resolveIsMobile({ coarsePointer: true, width: 1280 })).toBe(true);
  });

  it('treats a fine pointer on a wide viewport as desktop', () => {
    expect(resolveIsMobile({ coarsePointer: false, width: 1440 })).toBe(false);
    expect(resolveIsMobile({ coarsePointer: false, width: MOBILE_MAX_WIDTH + 1 })).toBe(
      false,
    );
  });

  it('falls back to mobile for a fine pointer on a narrow viewport (emulators / thin windows)', () => {
    expect(resolveIsMobile({ coarsePointer: false, width: 375 })).toBe(true);
    expect(resolveIsMobile({ coarsePointer: false, width: MOBILE_MAX_WIDTH })).toBe(true);
  });
});

import { describe, it, expect } from 'vitest';
import { shortPnl } from './stocks';

describe('shortPnl', () => {
  it('profits when the price falls below the short basis', () => {
    expect(shortPnl(100, 80, 5)).toBe(100);
  });

  it('loses when the price rises above the short basis', () => {
    expect(shortPnl(100, 120, 5)).toBe(-100);
  });

  it('is zero at break-even', () => {
    expect(shortPnl(50, 50, 3)).toBe(0);
  });

  it('scales with position size', () => {
    expect(shortPnl(40, 30, 10)).toBe(100);
  });
});

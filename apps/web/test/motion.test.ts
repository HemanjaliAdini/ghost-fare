import { afterEach, describe, expect, it, vi } from 'vitest';
import { countUp, countUpFrame } from '../src/lib/motion';

afterEach(() => vi.unstubAllGlobals());

describe('countUpFrame', () => {
  it('clamps a timestamp earlier than start to zero', () => {
    expect(countUpFrame(13032900, 1000, 990, 800)).toEqual({ t: 0, paise: 0 });
  });
  it('clamps a timestamp later than the end to the full amount', () => {
    expect(countUpFrame(13032900, 1000, 5000, 800)).toEqual({ t: 1, paise: 13032900 });
  });
  it('always yields non-negative integer paise within range', () => {
    for (let now = 900; now <= 1900; now += 7) {
      const f = countUpFrame(13032900, 1000, now, 800);
      expect(Number.isInteger(f.paise)).toBe(true);
      expect(f.paise).toBeGreaterThanOrEqual(0);
      expect(f.paise).toBeLessThanOrEqual(13032900);
    }
  });
});

describe('countUp', () => {
  const run = (timestamps: number[]) => {
    const el = { textContent: '', isConnected: true } as unknown as HTMLElement;
    const queue = [...timestamps];
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('requestAnimationFrame', (cb: (n: number) => void) => {
      const ts = queue.shift();
      if (ts !== undefined) cb(ts);
      return 0;
    });
    countUp(el, 13032900, 800);
    return el.textContent;
  };
  it('does not throw when the first frame is earlier than performance.now()', () => {
    expect(() => run([-50, 100, 5000])).not.toThrow();
  });
  it('ends on the exact engine amount when a frame is past the end', () => {
    expect(run([0, 5000])).toBe('₹1,30,329');
  });
});

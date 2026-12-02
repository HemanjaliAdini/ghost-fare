import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('apps/web/src/styles.css', 'utf8') + '\n' + readFileSync('apps/web/src/landing.css', 'utf8');
const rule = (sel: string): string => {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n|\\})\\s*${esc}\\s*\\{([^}]*)\\}`).exec(css);
  return m?.[1] ?? '';
};

describe('decorative layers never take clicks', () => {
  for (const sel of ['.atmos', '.fog', '.grain', '.vignette', '.hero-canvas', '.hero-fog', '.candles', '.crop img', '.crop::after']) {
    it(`${sel} has pointer-events: none`, () => {
      expect(rule(sel)).toMatch(/pointer-events:\s*none/);
    });
  }
  it('the sample strip clips its content', () => {
    expect(rule('.crop')).toMatch(/overflow:\s*hidden/);
    expect(rule('.strip')).toMatch(/overflow:\s*hidden/);
  });
  it('removes animation under prefers-reduced-motion', () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*animation:\s*none/);
  });
  it('the file input is visually hidden but still focusable (no display:none)', () => {
    const r = rule('.file-input');
    expect(r).toMatch(/opacity:\s*0/);
    expect(r).not.toMatch(/display:\s*none/);
  });
  it('programmatic focus on tabindex=-1 shows no outline', () => {
    expect(css).toMatch(/\[tabindex="-1"\]:focus:not\(:focus-visible\)\s*\{\s*outline:\s*none/);
  });
});

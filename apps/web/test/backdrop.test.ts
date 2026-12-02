import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GROUPS } from '../src/lib/haunt';

const css = readFileSync('apps/web/src/styles.css', 'utf8');
const html = readFileSync('apps/web/index.html', 'utf8');
const main = readFileSync('apps/web/src/main.ts', 'utf8');

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\:]/g, '\\$&');
const rule = (sel: string): string => new RegExp(`(?:^|\\n|\\})\\s*${esc(sel)}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
// The body of the first @media (min-width: 1100px) block that holds the glass rules.
const glassMedia = /@media \(min-width: 1100px\) \{([\s\S]*?)\n\}/.exec(css.slice(css.indexOf('Glassy bars')))?.[1] ?? '';

describe('lamplit backdrop', () => {
  it('is an empty element in index.html', () => {
    expect(html).toMatch(/<div class="backdrop" aria-hidden="true"><\/div>/);
  });
  it('is static: no animation, transition or image URL', () => {
    const r = rule('.backdrop');
    expect(r).toMatch(/radial-gradient/);
    expect(r).not.toMatch(/animation|transition|url\(/);
    expect(rule('body.is-landing .backdrop')).toMatch(/display:\s*none/);
    expect(css).not.toMatch(/\.backdrop[^{]*\{[^}]*animation/);
  });
  it('sits behind content and takes no clicks', () => {
    expect(rule('.backdrop')).toMatch(/z-index:\s*-1/);
    expect(rule('.backdrop')).toMatch(/pointer-events:\s*none/);
  });
});

describe('glass panels', () => {
  it('bars and side panels are translucent with blur, only from 1100px up', () => {
    expect(glassMedia).toMatch(/\.topbar[\s\S]*\.rail[\s\S]*\.rpanel[\s\S]*rgba\(21, 24, 31, \.8\)/);
    expect(glassMedia).toMatch(/backdrop-filter:\s*blur/);
    const outside = css.replace(glassMedia, '');
    expect(outside).not.toMatch(/(?<!-webkit-)backdrop-filter/);
  });
  it('the quote page stays opaque and is not made glassy', () => {
    expect(rule('.page')).toMatch(/background:\s*#fff/);
    expect(glassMedia).not.toMatch(/\.page\b|\.stage\b(?!-)|\.crop/);
  });
  it('the message drawer stays opaque', () => {
    expect(rule('.drawer')).toMatch(/background:\s*var\(--panel\)/);
  });
});

describe('numbered section labels', () => {
  it('keeps the original header texts', () => {
    expect(GROUPS.map((g) => g.title)).toEqual(['Costs not priced', 'Conditions that can cost you', 'Claims vs fine print']);
    expect(main).toMatch(/grp2\.title/);
    expect(main).toMatch(/, 'True total'\),/);
  });
  it('puts the numbers in separate spans', () => {
    expect(main).toMatch(/h\('span', \{ class: 'sec-no', 'aria-hidden': 'true' \}, `\$\{String\(gi \+ 1\)\.padStart\(2, '0'\)\} \/ `\)/);
    expect(main).toMatch(/id: 'rp-no'[^)]*'04 \/ '/);
  });
  it('setTab updates the text node and keeps the number span', () => {
    expect(main).not.toMatch(/label\.textContent\s*=/);
    expect(main).toMatch(/rp-no/);
  });
  it('the number style is mono, not a new font', () => {
    expect(rule('.sec-no')).toMatch(/font-family:\s*var\(--mono\)/);
    expect((css.match(/@font-face/g) ?? []).length).toBe(1);
  });
});

describe('bracket chips', () => {
  it('are drawn by pseudo-elements, hidden from screen readers', () => {
    expect(rule('.st::before')).toMatch(/content:\s*'\['/);
    expect(rule('.st::before')).toMatch(/content:\s*'\[' \/ ''/);
    expect(rule('.st::after')).toMatch(/content:\s*'\]'/);
    expect(css).toMatch(/\n\.st \{ gap: 0; text-transform: uppercase;/);
  });
  it('no brackets are written into the DOM text', () => {
    expect(main).not.toMatch(/class: 'st[^']*'[^)]*\},\s*[`'][\[]/);
  });
});

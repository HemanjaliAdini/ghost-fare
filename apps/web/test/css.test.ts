import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const appCss = readFileSync('apps/web/src/styles.css', 'utf8');
const css = appCss + '\n' + readFileSync('apps/web/src/landing.css', 'utf8');
const html = readFileSync('apps/web/index.html', 'utf8');
const rule = (sel: string): string => {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n|\\})\\s*${esc}\\s*\\{([^}]*)\\}`).exec(css);
  return m?.[1] ?? '';
};

describe('decorative layers never take clicks', () => {
  for (const sel of ['.hero-canvas', '.hero-fog', '.crop img']) {
    it(`${sel} has pointer-events: none`, () => {
      expect(rule(sel)).toMatch(/pointer-events:\s*none/);
    });
  }
  it('overlay wrappers pass clicks through; only their controls take them', () => {
    expect(rule('.ov-tr')).toMatch(/pointer-events:\s*none/);
    expect(rule('.ov-tr > *')).toMatch(/pointer-events:\s*auto/);
  });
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

describe('workspace style: no paper, stamps, candles or fog in the app', () => {
  it('uses none of the old decoration classes or colours', () => {
    for (const word of ['parchment', 'candle', 'flame', '.stamp', 'clip-path', '.atmos', '.fog', '.grain', '.vignette', 'wax', 'brass']) {
      expect(appCss.includes(word), word).toBe(false);
    }
  });
  it('the page has no atmosphere layers', () => {
    expect(html).not.toMatch(/atmos|fog|grain|vignette/);
  });
  it('landing stamps are plain pills', () => {
    const landing = readFileSync('apps/web/src/landing.css', 'utf8');
    expect(landing).not.toMatch(/rotate\(/);
    expect(landing).not.toMatch(/border:\s*3px double/);
  });
  it('only floating elements carry a shadow', () => {
    for (const sel of ['.page', '.card', '.stat', '.rail', '.rpanel', '.day']) {
      expect(rule(sel), sel).not.toMatch(/box-shadow/);
    }
    for (const sel of ['.ov', '.alert', '.drawer']) expect(rule(sel), sel).toMatch(/box-shadow/);
  });
});

describe('workspace style: tokens and type', () => {
  it('defines the grey scale and one accent', () => {
    const root = /:root\s*\{([^}]*)\}/.exec(appCss)?.[1] ?? '';
    for (const [name, hex] of [
      ['--bg', '#0e1014'],
      ['--panel', '#15181f'],
      ['--card', '#1f232b'],
      ['--line', '#2c323e'],
      ['--text-2', '#a2a6af'],
      ['--text-1', '#ebebf0'],
      ['--ecto', '#5ef0d6'],
      ['--amber', '#f5b14c'],
      ['--red', '#f0605d'],
      ['--green', '#7feeb7'],
    ] as const) {
      expect(root, name).toContain(`${name}: ${hex}`);
    }
  });
  it('uses Satoshi as the UI font and self-hosts it with its licence', () => {
    expect(appCss).toMatch(/@font-face\s*\{[^}]*font-family:\s*'Satoshi'[^}]*\/fonts\/satoshi\/Satoshi-Variable\.woff2/);
    expect(/--sans:\s*'Satoshi'/.test(appCss)).toBe(true);
    expect(existsSync('apps/web/public/fonts/satoshi/Satoshi-Variable.woff2')).toBe(true);
    expect(existsSync('apps/web/public/fonts/satoshi/LICENSE-FFL.txt')).toBe(true);
  });
  it('only the landing hero headline uses the display serif', () => {
    const uses = css.split('\n').filter((l) => l.includes('var(--display)') && !l.includes('--display:'));
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatch(/font-family: var\(--display\); max-width: none/);
  });
  it('alert text meets the recording sizes (14px title, 13px body)', () => {
    expect(rule('.alert-t')).toMatch(/font-size:\s*14px/);
    expect(rule('.alert-b')).toMatch(/font-size:\s*13px/);
  });
});

describe('workspace layout', () => {
  it('has the three-column desktop grid and a 48px top bar', () => {
    expect(rule('.ws-body')).toMatch(/grid-template-columns:\s*280px minmax\(0, 1fr\) var\(--rp-w\)/);
    expect(rule('.topbar')).toMatch(/min-height:\s*48px/);
  });
  it('the right panel defaults to 380px and the zoom buttons are 40px squares', () => {
    expect(appCss).toMatch(/--rp-w:\s*380px/);
    expect(rule('.ov-zoom button')).toMatch(/width:\s*40px;\s*height:\s*40px/);
  });
  it('rail and panel become bottom sheets below 1100px', () => {
    expect(appCss).toMatch(/@media \(max-width: 1099px\)\s*\{[\s\S]*\.rail, \.rpanel \{ position: fixed/);
  });
  it('the alert stack is 320px wide', () => {
    expect(rule('.ov-tr')).toMatch(/width:\s*320px/);
  });
});

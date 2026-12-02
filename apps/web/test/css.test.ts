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

describe('queue card ghost icon', () => {
  it('is a 16px column, a 17px dot box matching the title line, and glows in its group colour', () => {
    expect(rule('.ix')).toMatch(/grid-template-columns:\s*16px /);
    expect(rule('.ix .dot')).toMatch(/width:\s*16px/);
    expect(rule('.ix .dot')).toMatch(/height:\s*17px/);
    expect(rule('.ix .dot .gicon')).toMatch(/drop-shadow\([^)]*currentColor\)/);
  });
  it('queue cards render the icon at size 19 (about 16px of ghost) for open and answered', () => {
    const main = readFileSync('apps/web/src/main.ts', 'utf8');
    expect(main).toMatch(/ghostIcon\(19, iconStyle\(g\.status\) === 'hollow'\)/);
  });
});

describe('decorative layers never take clicks', () => {
  for (const sel of ['.hero-canvas', '.hero-fog', '.crop img']) {
    it(`${sel} has pointer-events: none`, () => {
      expect(rule(sel)).toMatch(/pointer-events:\s*none/);
    });
  }
  it('nothing floats over the quote: the stage bar, alert shelf and dock are in the flow', () => {
    for (const sel of ['.stage-top', '.alerts', '.stage-dock']) {
      expect(rule(sel), sel).toMatch(/flex:\s*none/);
      expect(rule(sel), sel).not.toMatch(/position:\s*(absolute|fixed)/);
    }
    expect(rule('.stage')).toMatch(/flex:\s*1/);
    expect(rule('.stage')).not.toMatch(/position:\s*absolute/);
    expect(appCss).not.toMatch(/\.ov-tr|\.ov\s*\{/);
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
    for (const sel of ['.page', '.card', '.stat', '.rail', '.rpanel', '.day', '.stage-top', '.stage-dock', '.chipbox']) {
      expect(rule(sel), sel).not.toMatch(/box-shadow/);
    }
    for (const sel of ['.alert', '.drawer']) expect(rule(sel), sel).toMatch(/box-shadow/);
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
  it('alerts sit in a shelf of cards at least 260px wide, and the shelf is gone when empty', () => {
    expect(rule('.alerts')).toMatch(/grid-template-columns:\s*repeat\(auto-fit, minmax\(260px, 1fr\)\)/);
    expect(rule('.alerts:empty')).toMatch(/display:\s*none/);
  });
});

describe('True total table', () => {
  const t = (sel: string): string => rule(sel);
  it('has three columns: component takes the room, state and amount fit their content', () => {
    expect(t('.ledger-table .c-state, .ledger-table .c-amt')).toMatch(/width:\s*1%/);
    expect(t('.ledger-table .cell-state')).toMatch(/white-space:\s*nowrap/);
  });
  it('headers have a gap between them and never run together', () => {
    expect(t('.ledger-table th')).toMatch(/padding:\s*0 0 6px 14px/);
    expect(t('.ledger-table th')).toMatch(/white-space:\s*nowrap/);
    expect(t('.ledger-table th:first-child, .ledger-table td:first-child')).toMatch(/padding-left:\s*0/);
  });
  it('amounts are right-aligned and set in the mono font', () => {
    expect(t('.ledger-table th.cell-amt, .ledger-table td.cell-amt, .ledger-table tfoot td:last-child')).toMatch(/text-align:\s*right/);
    expect(t('.ledger-table .val')).toMatch(/font-family:\s*var\(--mono\)/);
    expect(t('.ledger-table .val')).toMatch(/tabular-nums/);
  });
  it('component labels wrap at word boundaries, never letter by letter', () => {
    expect(t('.ledger-table .comp')).not.toMatch(/anywhere/);
  });
});

describe('Your trip card', () => {
  it('toggles are real buttons with a pressed state style', () => {
    expect(appCss).toMatch(/\.tog\[aria-pressed="true"\]/);
    expect(rule('.tog')).toMatch(/min-height:\s*32px/);
  });
});

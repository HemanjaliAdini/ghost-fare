import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reducedMotion, setGentle } from '../src/lib/motion';
import { WORLD_LINES } from '../src/lib/haunt';

const css = readFileSync('apps/web/src/styles.css', 'utf8');
const main = readFileSync('apps/web/src/main.ts', 'utf8');
const html = readFileSync('apps/web/index.html', 'utf8');
const pkg = JSON.parse(readFileSync('apps/web/package.json', 'utf8')) as { dependencies: Record<string, string> };

function block(src: string, open: number): string {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open + 1, i);
  }
  return '';
}
const frames = (name: string): string => {
  const m = new RegExp(`@keyframes\\s+${name}\\s*\\{`).exec(css);
  return m ? block(css, m.index + m[0].length - 1) : '';
};
const rule = (sel: string): string => {
  const esc = sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&');
  return new RegExp(`(?:^|\\n|\\})\\s*${esc}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
};

afterEach(() => {
  setGentle(false);
  vi.unstubAllGlobals();
});

describe('R11: Gentle mode counts as reduced motion', () => {
  it('reducedMotion() follows the Gentle switch whatever the OS says', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(reducedMotion()).toBe(false);
    setGentle(true);
    expect(reducedMotion()).toBe(true);
    setGentle(false);
    expect(reducedMotion()).toBe(false);
  });
  it('removes every animation and transition, pseudo-elements included, and hides the scene', () => {
    const m = /body\.gentle \*, body\.gentle \*::before, body\.gentle \*::after \{([^}]*)\}/.exec(css);
    expect(m?.[1]).toMatch(/animation:\s*none\s*!important/);
    expect(m?.[1]).toMatch(/transition:\s*none\s*!important/);
    expect(css).toMatch(/body\.gentle \.backdrop, body\.gentle \.lantern-dim \{\s*display:\s*none\s*!important/);
  });
  it('every Round 2 look is scoped to "not gentle", so Gentle keeps the calm design', () => {
    for (const sel of ['.wordmark', '.spooky', '.ix-banished', '.world-line', '.chip .lbl', '#ask-text', '.st', '.st::before', '.st::after']) {
      expect(css, sel).toContain(`body:not(.gentle) ${sel}`);
    }
  });
  it('main.ts turns the body class and the shared motion flag on together', () => {
    expect(main).toMatch(/setGentle\(settings\.gentle\);\s*document\.body\.classList\.toggle\('gentle', settings\.gentle\)/);
  });
});

describe('R9: lantern', () => {
  it('only transform animates; the sweep rests off the page, which is its final state', () => {
    const body = frames('lantern-sweep');
    expect(body).toMatch(/from\s*\{\s*transform:\s*translateY\(-12%\)/);
    expect(body).toMatch(/to\s*\{\s*transform:\s*translateY\(100%\)/);
    expect(body).not.toMatch(/opacity|filter|top|left|height/);
    expect(rule('.lantern-sweep')).toMatch(/transform:\s*translateY\(100%\)/);
  });
  it('the dim layer is inert, hidden by default and under the markers', () => {
    const dim = rule('.lantern-dim');
    expect(dim).toMatch(/display:\s*none/);
    expect(dim).toMatch(/pointer-events:\s*none/);
    expect(dim).toMatch(/z-index:\s*1/);
    expect(rule('.mark')).toMatch(/z-index:\s*2/);
    expect(main).toMatch(/class: 'lantern-dim', 'aria-hidden': 'true'/);
  });
  it('the lantern is a mask hole in a dark veil: no light colour, no ring, no filter', () => {
    const disc = rule('.lantern-disc');
    expect(disc).toMatch(/mask-image:\s*radial-gradient\(circle at var\(--lx[^;]*var\(--ly/);
    expect(disc).toMatch(/pointer-events|inset:\s*0/);
    // the clear centre is transparent and the soft edge is about 40px wide
    const m = /transparent\s+(\d+)px,\s*#000\s+(\d+)px/.exec(disc);
    expect(m).not.toBeNull();
    expect(Number(m![2]) - Number(m![1])).toBe(40);
    // every colour used by the lantern and sweep layers is the dark veil colour
    for (const sel of ['.lantern-disc', '.lantern-sweep']) {
      const colours = [...rule(sel).matchAll(/rgba?\(([^)]*)\)|#[0-9a-f]{3,8}\b/gi)]
        .map((c) => c[0])
        .filter((c) => c !== '#000');
      for (const c of colours) expect(c, sel).toMatch(/^rgba\(5, 4, 12,/);
    }
    expect(disc).not.toMatch(/box-shadow|backdrop-filter|filter|border|outline|white|#fff/i);
    expect(rule('.lantern-dim')).toMatch(/pointer-events:\s*none/);
    // markers are not brightened inside the lantern
    expect(css).not.toMatch(/brightness\(/);
  });
  it('the sweep is skippable by key or click and runs once per quote load', () => {
    expect(main).toMatch(/addEventListener\('keydown', end, true\)/);
    expect(main).toMatch(/addEventListener\('pointerdown', end, true\)/);
    expect(main).toMatch(/summon\(playSweep\(\)\)/);
  });
  it('the sweep is skipped when the lantern effect is off (reduced motion or Gentle)', () => {
    expect(main).toMatch(/if \(!stage \|\| !effects\(\)\.lantern\) return false;/);
  });
  it('the toggle exists and keeps the page text in the DOM', () => {
    expect(main).toMatch(/'data-tool': 'lantern'/);
    expect(main).not.toMatch(/aria-hidden[^\n]*\.page/);
  });
});

describe('R10: sound', () => {
  it('is off by default and every sound shows a caption toast', () => {
    expect(main).toMatch(/function cue\(kind[^)]*\)[^{]*\{\s*if \(sound\.play\(kind\)\) pushAlert\('teal', 'Sound', captionFor\(kind\)/);
  });
  it('the four triggers exist', () => {
    expect(main).toMatch(/cue\('breath'\)/);
    expect(main).toMatch(/cue\('chime'\)/);
    expect(main).toMatch(/cue\('chord'\)/);
    expect(main).toMatch(/sound\.startHum\(\)/);
  });
  it('uses no audio files', () => {
    expect(readFileSync('apps/web/src/lib/sound.ts', 'utf8')).not.toMatch(/\.(mp3|wav|ogg|m4a)|new Audio\(/);
  });
});

describe('R12: in-world copy', () => {
  it('uses the exact sentences', () => {
    expect(WORLD_LINES.scanning).toBe('Listening for ghosts in the fine print...');
    expect(WORLD_LINES.atPeace).toBe('The quote is at peace. Every cost is known.');
    expect(WORLD_LINES.noChanges).toBe('Nothing vanished between these two quotes.');
  });
  it('the plain labels are untouched', () => {
    for (const text of ["'True total'", "'Draft message'", "'Claims vs fine print'", "'Save'", "'Draft message to agency'", "'Copy message'"]) {
      expect(main.includes(text) || readFileSync('apps/web/src/lib/haunt.ts', 'utf8').includes(text), text).toBe(true);
    }
  });
});

describe('R13: backdrop, type and labels', () => {
  it('bundles Creepster and Special Elite and credits them', () => {
    expect(pkg.dependencies['@fontsource/creepster']).toBeTruthy();
    expect(pkg.dependencies['@fontsource/special-elite']).toBeTruthy();
    expect(main).toContain("import '@fontsource/creepster/400.css'");
    expect(main).toContain("import '@fontsource/special-elite/400.css'");
    expect(readFileSync('README.md', 'utf8')).toMatch(/@fontsource\/creepster[\s\S]*SIL OFL|SIL OFL[\s\S]*@fontsource\/creepster/);
  });
  it('the backdrop is inert, CSS only and not on the landing page', () => {
    expect(html).toContain('class="backdrop"');
    expect(html).toContain('aria-hidden="true"');
    expect(html.split('<body>')[1] ?? '').not.toMatch(/<img/);
    const bd = rule('.backdrop');
    expect(bd).toMatch(/pointer-events:\s*none/);
    expect(bd).toMatch(/position:\s*fixed/);
    expect(css).toMatch(/body\.is-landing \.backdrop \{ display: none; \}/);
    expect(css).not.toMatch(/url\([^)]*\.(png|jpe?g|gif|webp|mp3|wav)/i);
  });
  it('backdrop animations use only opacity and transform', () => {
    for (const name of ['glow-flicker', 'dust-rise']) {
      const used = [...frames(name).matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      for (const p of used) expect(['opacity', 'transform'], `${name}: ${p}`).toContain(p);
    }
    expect(Math.min(...[...frames('glow-flicker').matchAll(/opacity:\s*([\d.]+)/g)].map((m) => Number(m[1])))).toBeGreaterThanOrEqual(0.8);
  });
  it('the quote page stays opaque and nothing glassy touches it', () => {
    expect(rule('.page')).toMatch(/background:\s*#fff/);
    for (const m of css.matchAll(/([^{}]+)\{[^}]*backdrop-filter:\s*blur/g)) {
      expect(m[1], m[1]).not.toMatch(/\.page\b|\.stage\b(?!-)/);
    }
  });
  it('bottom sheets on small screens stay opaque (glass applies from 1100px up)', () => {
    expect(css).toMatch(/@media \(min-width: 1100px\) \{\s*body:not\(\.gentle\):not\(\.is-landing\) :is\(\.rail, \.rpanel\)/);
  });
  it('the display fonts appear only where R13.2 allows', () => {
    const uses = (v: string): string[] => css.split('\n').filter((l) => l.includes(`var(${v})`) && !l.includes(`${v}:`));
    for (const l of uses('--spooky')) expect(l).toMatch(/\.wordmark|\.spooky|\.ix-banished/);
    for (const l of uses('--typewriter')) expect(l).toMatch(/\.world-line|\.chip \.lbl|#ask-text/);
    expect(uses('--spooky')).toHaveLength(3);
    expect(uses('--typewriter')).toHaveLength(3);
  });
  it('numbered labels are separate spans; the title text nodes are unchanged', () => {
    expect(main).toMatch(/h\('span', \{ class: 'sec-no', 'aria-hidden': 'true' \}, `\$\{String\(gi \+ 1\)\.padStart\(2, '0'\)\} \/ `\), grp2\.title/);
    expect(main).toMatch(/'04 \/ '\), 'True total'\)/);
    expect(main).not.toMatch(/label\.textContent\s*=/);
    expect(css).toMatch(/\.q-group h3|^h3 \{[^}]*text-transform:\s*uppercase/m);
    expect(rule('h3')).toMatch(/text-transform:\s*uppercase/);
  });
  it('bracket chips are generated content with an empty alt text', () => {
    expect(css).toContain("content: '[' / ''");
    expect(css).toContain("content: ']' / ''");
  });
  it('violet is used for halos, mist and the backdrop only, never as a text colour', () => {
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const body = m[2]!;
      if (/(^|;|\s)color:\s*[^;]*spectral/.test(body)) throw new Error(`text colour uses violet: ${m[1]}`);
    }
    expect(css).toMatch(/--spectral:\s*#a78bfa/);
  });
});

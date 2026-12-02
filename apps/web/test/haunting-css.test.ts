import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pulse, reducedMotion } from '../src/lib/motion';

const css = readFileSync('apps/web/src/styles.css', 'utf8');
const main = readFileSync('apps/web/src/main.ts', 'utf8');

/** Body of a block that starts at `open` (the index of its `{`), with nested braces matched. */
function block(src: string, open: number): string {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open + 1, i);
  }
  return '';
}

function keyframes(): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) out.set(m[1]!, block(css, m.index! + m[0].length - 1));
  return out;
}

/** Body of the rule whose selector is exactly `sel`. */
function rule(sel: string): string {
  const esc = sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n|\\})\\s*${esc}\\s*\\{([^}]*)\\}`).exec(css);
  return m?.[1] ?? '';
}

const props = (body: string): string[] =>
  body
    .split(';')
    .map((d) => d.split(':')[0]!.trim())
    .filter((p) => p.length > 0 && !p.includes('{') && !p.includes('}'));

const lastFrame = (name: string): string => {
  const body = keyframes().get(name) ?? '';
  const frames = [...body.matchAll(/(from|to|\d+%)\s*\{([^}]*)\}/g)];
  return frames[frames.length - 1]?.[2] ?? '';
};

const opacities = (name: string): number[] =>
  [...(keyframes().get(name) ?? '').matchAll(/opacity:\s*([\d.]+)/g)].map((m) => Number(m[1]));

afterEach(() => vi.unstubAllGlobals());

describe('haunting: only transform, opacity and filter are animated', () => {
  const frames = keyframes();
  it('finds the keyframes', () => {
    expect(frames.size).toBeGreaterThan(15);
  });
  for (const [name, body] of frames) {
    it(`@keyframes ${name}`, () => {
      const used = new Set<string>();
      for (const m of body.matchAll(/(?:from|to|\d+%(?:\s*,\s*\d+%)*)\s*\{([^}]*)\}/g)) for (const p of props(m[1]!)) used.add(p);
      for (const p of used) expect(['transform', 'opacity', 'filter'], `${name}: ${p}`).toContain(p);
    });
  }
  it('every animation names keyframes that exist', () => {
    for (const m of css.matchAll(/animation(?:-name)?:\s*([a-z][\w-]*)/g)) {
      if (m[1] === 'none') continue;
      expect(frames.has(m[1]!), m[1]).toBe(true);
    }
  });
  it('nothing transitions a layout property or a shadow', () => {
    for (const m of css.matchAll(/transition:\s*([^;]+);/g)) {
      for (const part of m[1]!.split(',')) {
        const prop = part.trim().split(/\s+/)[0]!;
        expect(['all', 'width', 'height', 'top', 'left', 'right', 'bottom', 'margin', 'padding', 'box-shadow', 'outline'], m[0]).not.toContain(prop);
      }
    }
  });
});

describe('haunting: reduced motion shows the final state at once', () => {
  it('removes every animation and transition, pseudo-elements included', () => {
    const m = /@media \(prefers-reduced-motion: reduce\)\s*\{\s*([^{]+)\{([^}]*)\}/.exec(css);
    expect(m).not.toBeNull();
    expect(m![1]).toMatch(/\*,\s*\*::before,\s*\*::after/);
    expect(m![2]).toMatch(/animation:\s*none\s*!important/);
    expect(m![2]).toMatch(/transition:\s*none\s*!important/);
  });

  it('the base style of each haunting class is already its final, readable state', () => {
    // Halo: lit while open, out once banished.
    expect(rule('.mark::after')).toMatch(/opacity:\s*\.5/);
    expect(rule('.mark.is-selected::after')).toMatch(/opacity:\s*\.9/);
    expect(rule('.mark.is-answered::after')).toMatch(/opacity:\s*0/);
    // Vanished text stays readable (>= 0.75 opacity keeps 4.5:1 for --text-0).
    expect(Number(/opacity:\s*([\d.]+)/.exec(rule('.m-vanished .txt'))?.[1])).toBeGreaterThanOrEqual(0.75);
    // Pending total: translucent at rest, never below the readable floor.
    expect(Number(/opacity:\s*([\d.]+)/.exec(rule('.ledger-table tfoot .ghostly'))?.[1])).toBeGreaterThanOrEqual(0.78);
    expect(Math.min(...opacities('pend-flicker'))).toBeGreaterThanOrEqual(0.78);
    // Nothing that has to be read starts hidden in its base rule.
    for (const sel of ['.flicker-in', '.ledger-table tfoot .solidify', '.ledger-table tr.materialise > td', '.ix.just-banished .ix-banished', '.mark.rising .glyph', '.float-ghost', '.drift.down', '.drift.up']) {
      const body = rule(sel);
      expect(body, sel).not.toMatch(/(^|;|\s)opacity:\s*0\s*(;|$)/);
      expect(body, sel).not.toMatch(/visibility:\s*hidden/);
    }
  });

  it('each entrance animation ends on the normal style', () => {
    expect(lastFrame('float-up')).toMatch(/opacity:\s*1/);
    expect(lastFrame('float-up')).toMatch(/transform:\s*none/);
    expect(lastFrame('float-up')).toMatch(/blur\(0\)/);
    expect(lastFrame('float-in')).toMatch(/opacity:\s*1/);
    expect(lastFrame('materialise')).toMatch(/opacity:\s*1/);
    expect(lastFrame('solidify')).toMatch(/opacity:\s*1/);
    expect(lastFrame('seal-in')).toMatch(/opacity:\s*1/);
    expect(lastFrame('flicker-in')).toMatch(/opacity:\s*1/);
    expect(lastFrame('halo-in')).toMatch(/opacity:\s*\.5/);
    expect(lastFrame('halo-out')).toMatch(/opacity:\s*0/);
  });

  it('entrances never take longer than 1.5 s', () => {
    for (const m of css.matchAll(/animation:\s*[\w-]+\s+([\d.]+)(m?s)\s+(?!ease-in-out infinite|linear infinite)[^;]*?\b1\b/g)) {
      const ms = m[2] === 's' ? Number(m[1]) * 1000 : Number(m[1]);
      expect(ms, m[0]).toBeLessThanOrEqual(1500);
    }
  });

  it('JS effects skip themselves under reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(reducedMotion()).toBe(true);
    const added: string[] = [];
    const el = { classList: { add: (c: string) => added.push(c), remove: () => undefined } } as unknown as Element;
    pulse(el, 'shiver', 300);
    pulse(el, 'banishing', 1000);
    expect(added).toEqual([]);
  });

  it('main.ts creates no wisps, count-up delay or solidify under reduced motion', () => {
    expect(main).toMatch(/function banishFx\(id: string\): void \{\s*if \(reducedMotion\(\)\) return;/);
    expect(main).toMatch(/solidify = totalPhase\([^)]*\) === 'solidify' && !reducedMotion\(\)/);
    expect(main).toMatch(/materialiseTiming\(reducedMotion\(\)\)/);
  });
});

describe('haunting: atmosphere', () => {
  it('the mist is faint, takes no clicks and sits on the edges only', () => {
    const body = rule('.stage-wrap::before');
    expect(Number(/opacity:\s*([\d.]+)/.exec(body)?.[1])).toBeLessThanOrEqual(0.12);
    expect(body).toMatch(/pointer-events:\s*none/);
    expect(body).toMatch(/left \/ 8% 100% no-repeat/);
    expect(body).toMatch(/right \/ 8% 100% no-repeat/);
    expect(body).not.toMatch(/position:\s*fixed/);
  });
  it('the empty-state ghost is decorative and floats with a transform', () => {
    expect(rule('.float-ghost')).toMatch(/animation:\s*float-idle/);
    expect(main).toMatch(/emptyGhost\(\)/);
  });
});

describe('haunting: the demo recorder\u2019s selectors survive', () => {
  it('keeps the ids and classes the app is driven by', () => {
    for (const token of ['class: `ix ', "'mark ", "'glyph'", "'chip'", "'ledger-table'", "'index-panel'", "'total-panel'", "'ghost-panel'", "'ask-panel'", "'seance-h'", "'stage'", "'pages'", "'alerts'", "'legend'", "'pills'"]) {
      expect(main.includes(token) || main.includes(token.replace(/'/g, '`')), token).toBe(true);
    }
    for (const sel of ['.ix', '.mark', '.glyph', '.chip', '.ledger-table', '.rail', '.rpanel', '.stage', '.seance', '.item', '.dot']) {
      expect(css.includes(sel), sel).toBe(true);
    }
  });
});

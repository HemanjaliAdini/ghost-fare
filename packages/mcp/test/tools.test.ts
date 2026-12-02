import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { assessQuote, diffQuotes, draftAgencyMessage, extractQuote, readApiKey, NO_KEY_MESSAGE } from '../src/tools.js';

const A = 'fixtures/quote-a.json';
const B = 'fixtures/quote-b.json';

interface Ghost { category: string; sourceText: string; sources: string[]; places: number; question: string; reason: string; label: string; id: string }
interface Assessed {
  ghostCount: number;
  ghosts: Ghost[];
  components: Array<{ key: string; state: string; paise?: number; formatted?: string }>;
  total: { status: string; missing?: Array<{ key: string }>; paise?: number; formatted?: string };
}

const data = async <T>(p: Promise<{ ok: boolean }>): Promise<T> => {
  const r = (await p) as { ok: boolean; data?: T; error?: string };
  if (!r.ok) throw new Error(r.error);
  return r.data as T;
};

describe('assess_quote on Quote A (golden)', async () => {
  const out = await data<Assessed>(assessQuote({ path: A }));
  const has = (cat: string, ...re: RegExp[]): boolean =>
    out.ghosts.some((g) => g.category === cat && (re.length === 0 || g.sources.some((t) => re.some((r) => r.test(t)))));

  it('returns ghosts G1, G2 and G4-G11', () => {
    expect(has('occupancy')).toBe(true); // G1
    expect(has('missing-leg', /shinkansen/i, /hotel.*station/i, /station.*hotel/i)).toBe(true); // G2
    expect(has('contradiction', /transparent/i, /no hidden/i, /hidden cost/i)).toBe(true); // G4
    expect(has('tax-treatment')).toBe(true); // G5
    expect(has('tax-treatment', /visa/i, /5[,.]?000/, /consulate/i, /vfs/i)).toBe(true); // G6
    expect(has('conditional-charge')).toBe(true); // G7
    expect(has('excluded', /airfare/i, /flights?/i, /air ticket/i)).toBe(true); // G8
    expect(has('contradiction', /check.?out/i, /10\s*am/i, /12[:.]00/i, /noon/i)).toBe(true); // G9
    expect(has('refund-risk')).toBe(true); // G10
    expect(has('vague-substitute', /similar/i)).toBe(true); // G11
  });

  it('counts merged ghosts and lists every wording of each', () => {
    expect(out.ghostCount).toBe(16);
    expect(out.ghosts).toHaveLength(16);
    const occ = out.ghosts.filter((g) => g.category === 'occupancy');
    expect(occ).toHaveLength(1);
    expect(occ[0]!.places).toBe(3);
    expect(occ[0]!.sources).toEqual(['2 Adults', '1 Double Bed', 'Total No. of adults (2)']);
    expect(out.ghosts.filter((g) => g.category === 'missing-leg')).toHaveLength(1);
  });

  it('every ghost has wording, a reason, a question and a text label', () => {
    for (const g of out.ghosts) {
      expect(g.sourceText.length).toBeGreaterThan(0);
      expect(g.reason.length).toBeGreaterThan(0);
      expect(g.question.length).toBeGreaterThan(0);
      expect(g.label.length).toBeGreaterThan(0);
    }
  });

  it('the total is pending, lists the missing components and has no number', () => {
    expect(out.total.status).toBe('pending');
    expect(out.total.paise).toBeUndefined();
    const missing = out.total.missing?.map((m) => m.key) ?? [];
    expect(missing).toContain('land');
    expect(missing).toContain('airfare');
    expect(out.components.every((c) => c.state === 'unknown')).toBe(true);
  });

  it('confirmed answers complete the total through the engine, in integer paise', async () => {
    const keys = out.components.map((c) => c.key);
    const answers = keys.map((k) =>
      k === 'land' ? { component: k, kind: 'amount' as const, rupees: '2,00,000' } : { component: k, kind: 'included' as const },
    );
    const done = await data<Assessed>(assessQuote({ path: A, answers: answers as never }));
    expect(done.total.status).toBe('complete');
    expect(done.total.paise).toBe(20_000_000);
    expect(done.total.formatted).toBe('₹2,00,000');
  });

  it('a partial answer leaves the total pending', async () => {
    const done = await data<Assessed>(
      assessQuote({ path: A, answers: [{ component: 'land', kind: 'amount', rupees: '2,00,000' }] }),
    );
    expect(done.total.status).toBe('pending');
    expect(done.total.missing?.map((m) => m.key)).not.toContain('land');
  });

  it('accepts an inline quote and gives the same ghost count', async () => {
    const quote = JSON.parse(readFileSync(A, 'utf8')) as Record<string, unknown>;
    const inline = await data<Assessed>(assessQuote({ quote }));
    expect(inline.ghosts.length).toBe(out.ghosts.length);
  });
});

describe('assess_quote errors', () => {
  it('rejects neither or both of quote and path', async () => {
    expect((await assessQuote({})).ok).toBe(false);
    expect((await assessQuote({ path: A, quote: {} })).ok).toBe(false);
  });
  it('rejects a wrong shape, a missing file, a non-json path, bad json', async () => {
    expect(await assessQuote({ quote: { nope: 1 } })).toMatchObject({ ok: false });
    expect(await assessQuote({ path: 'fixtures/missing.json' })).toMatchObject({ ok: false });
    expect(await assessQuote({ path: 'package.json' })).toMatchObject({ ok: false });
    expect(await assessQuote({ path: 'README.md' })).toMatchObject({ ok: false, error: 'The path must be a .json file.' });
  });
  it('rejects a bad answer', async () => {
    expect(await assessQuote({ path: A, answers: [{ component: 'land', kind: 'amount' }] })).toMatchObject({ ok: false });
    expect(await assessQuote({ path: A, answers: [{ component: 'land', kind: 'amount', rupees: 'abc' }] })).toMatchObject({ ok: false });
    expect(await assessQuote({ path: A, answers: [{ component: 'land', kind: 'amount', rupees: '-5' }] })).toMatchObject({ ok: false });
  });
});

describe('diff_quotes (golden)', () => {
  it('returns 632500 paise and the vanished Hotel → Station car', async () => {
    const d = await data<{
      differencePaise: number;
      formatted: string;
      direction: string;
      items: Array<{ kind: string; day: number; text: string }>;
      summary: { headline: string; sentences: string[] };
      questions: string[];
    }>(diffQuotes({ pathA: A, pathB: B }));
    expect(d.differencePaise).toBe(632500);
    expect(d.formatted).toBe('₹6,325');
    expect(d.direction).toBe('b-cheaper');
    expect(d.items.some((i) => i.kind === 'removed' && i.day === 4 && /Hotel → Station/.test(i.text))).toBe(true);
    expect(d.summary.headline).toContain('₹6,325');
    expect(d.questions.length).toBeGreaterThan(0);
  });
  it('needs both quotes', async () => {
    expect(await diffQuotes({ pathA: A })).toMatchObject({ ok: false });
  });
});

describe('draft_agency_message', () => {
  it('lists open price-affecting ghosts and drops answered ones', async () => {
    const all = await data<{ message: string; openQuestions: number }>(draftAgencyMessage({ path: A }));
    expect(all.message).toContain('travelling alone');
    expect(all.message).toMatch(/land package price/);
    expect(all.openQuestions).toBeGreaterThan(0);
    const some = await data<{ message: string }>(
      draftAgencyMessage({ path: A, answers: [{ component: 'land', kind: 'amount', rupees: '2,00,000' }] }),
    );
    expect(some.message).not.toMatch(/land package price/);
  });
});

describe('extract_quote without a key', () => {
  it('returns the clear error and suggests assess_quote', async () => {
    const r = await extractQuote({ path: 'x.pdf' }, {});
    expect(r).toEqual({ ok: false, error: NO_KEY_MESSAGE });
    expect(NO_KEY_MESSAGE).toContain('GEMINI_API_KEY');
    expect(NO_KEY_MESSAGE).toContain('assess_quote');
  });
  it('treats blank and unexpanded placeholders as no key', () => {
    expect(readApiKey({})).toBeNull();
    expect(readApiKey({ GEMINI_API_KEY: '  ' })).toBeNull();
    expect(readApiKey({ GEMINI_API_KEY: '${GEMINI_API_KEY}' })).toBeNull();
    expect(readApiKey({ GEMINI_API_KEY: 'abc' })).toBe('abc');
  });
  it('validates input before anything else', async () => {
    expect(await extractQuote({}, { GEMINI_API_KEY: 'k' })).toMatchObject({ ok: false });
    expect(await extractQuote({ path: 'README.md' }, { GEMINI_API_KEY: 'k' })).toMatchObject({ ok: false });
    expect(await extractQuote({ base64: Buffer.from('not a pdf').toString('base64') }, { GEMINI_API_KEY: 'k' })).toMatchObject({
      ok: false,
    });
  });
});

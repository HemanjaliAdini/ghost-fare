import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { buildSeance, headlineFor, describeItem, isCheckoutDay, type QuoteIn } from '../src/lib/seance.js';
import { parseRoute, routeHash } from '../src/lib/route.js';
import { newSession, buildAskMessage, type Extraction } from '../src/lib/model.js';

const load = (n: string): Extraction & QuoteIn => JSON.parse(readFileSync(`fixtures/${n}.json`, 'utf8')) as Extraction & QuoteIn;
const a = load('quote-a');
const b = load('quote-b');

describe('séance summary (golden: Quote A vs Quote B)', () => {
  const s = buildSeance(a, b);

  it('takes the amount from the engine diff: 632500 paise', () => {
    expect(s.differencePaise).toBe(632500);
    expect(s.diff.totalDifferencePaise).toBe(632500);
  });

  it('headline', () => {
    expect(s.summary.headline).toBe('Quote B is ₹6,325 per person cheaper. Here is what vanished.');
  });

  it('summary card is generated from the diff', () => {
    expect(s.summary.sentences).toContain('You save ₹6,325 each.');
    expect(s.summary.sentences).toContain(
      'You lose the private car to the station on Day 4, and the Tokyo City Tour moves onto your checkout day.',
    );
    expect(s.summary.sentences).toContain('Day 3 becomes a free leisure day.');
  });

  it('the diff has the removed car and the moved tour', () => {
    expect(s.diff.items.some((i) => i.kind === 'removed' && i.day === 4 && /Hotel → Station/.test(i.text))).toBe(true);
    expect(s.diff.items.some((i) => i.kind === 'moved' && /Tokyo City Tour/.test(i.text) && i.fromDay === 2 && i.day === 4)).toBe(true);
  });

  it('Day 6 leisure is unchanged; Day 3 leisure is new in Quote B (not a move)', () => {
    const leisure = (i: { text: string }): boolean => /^Leisure day/i.test(i.text);
    expect(s.diff.items.some((i) => leisure(i) && i.day === 6)).toBe(false);
    expect(s.diff.items.some((i) => leisure(i) && i.fromDay === 6)).toBe(false);
    expect(s.diff.items.some((i) => i.kind === 'added' && i.day === 3 && leisure(i))).toBe(true);
    const day6 = s.timeline.find((d) => d.day === 6)!;
    expect(day6.a.find(leisure)?.mark).toBe('same');
    expect(day6.b.find(leisure)?.mark).toBe('same');
    const day3 = s.timeline.find((d) => d.day === 3)!;
    expect(day3.b.find(leisure)?.mark).toBe('added');
  });

  it('Day 4 is the checkout day in Quote B', () => {
    expect(isCheckoutDay(b.itinerary!, 4)).toBe(true);
    expect(isCheckoutDay(b.itinerary!, 3)).toBe(false);
  });

  it('timeline marks: vanished in A only, moved on both sides, unchanged otherwise', () => {
    const day4 = s.timeline.find((d) => d.day === 4)!;
    expect(day4.a.find((e) => /Hotel → Station/.test(e.text))?.mark).toBe('vanished');
    expect(day4.b.some((e) => /Hotel → Station/.test(e.text))).toBe(false);
    expect(day4.b.find((e) => /Tokyo City Tour/.test(e.text))).toMatchObject({ mark: 'moved', fromDay: 2, toDay: 4 });
    const day2 = s.timeline.find((d) => d.day === 2)!;
    expect(day2.a.find((e) => /Tokyo City Tour/.test(e.text))).toMatchObject({ mark: 'moved', fromDay: 2, toDay: 4 });
    expect(day2.a.find((e) => /Breakfast/.test(e.text))?.mark).toBe('same');
  });

  it('every timeline entry is accounted for once per quote', () => {
    const inA = s.timeline.reduce((n, d) => n + d.a.length, 0);
    const inB = s.timeline.reduce((n, d) => n + d.b.length, 0);
    expect(inA).toBeLessThanOrEqual(a.itinerary!.length);
    expect(inB).toBeLessThanOrEqual(b.itinerary!.length);
    expect(inA).toBeGreaterThan(10);
    expect(s.timeline.flatMap((d) => d.a).filter((e) => e.mark === 'vanished')).toHaveLength(
      s.diff.items.filter((i) => i.kind === 'removed').length,
    );
  });

  it('questions cover the vanished car and the moved tour', () => {
    expect(s.questions.some((q) => /Hotel → Station/.test(q) && /Day 4/.test(q))).toBe(true);
    expect(s.questions.some((q) => /Tokyo City Tour/.test(q) && /Day 2 to Day 4/.test(q) && /check-out day/.test(q))).toBe(true);
  });
});

describe('headline wording', () => {
  it('follows the sign of the engine difference and never invents an amount', () => {
    expect(headlineFor(632500, true)).toBe('Quote B is ₹6,325 per person cheaper. Here is what vanished.');
    expect(headlineFor(632500, false)).toContain('Here is what changed.');
    expect(headlineFor(-100000, true)).toBe('Quote B is ₹1,000 per person dearer. Here is what changed.');
    expect(headlineFor(0, false)).toMatch(/same headline price/);
    expect(headlineFor(null, true)).toMatch(/no comparable headline price/);
    expect(headlineFor(null, true)).not.toMatch(/₹/);
  });

  it('property: the amount shown is exactly the engine paise formatted', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e9 }), (p) => {
        const text = headlineFor(p, true);
        const shown = /₹([\d,]+)/.exec(text)![1]!.replace(/,/g, '');
        return Number(shown) === Math.floor(p / 100);
      }),
    );
  });

  it('swapping the quotes flips cheaper to dearer', () => {
    expect(buildSeance(b, a).summary.headline).toBe('Quote B is ₹6,325 per person dearer. Here is what changed.');
  });

  it('a missing headline gives no saving', () => {
    const s = buildSeance({ ...a, header: { headline: '' } }, b);
    expect(s.differencePaise).toBeNull();
    expect(s.summary.sentences.join(' ')).not.toMatch(/You save/);
  });
});

describe('describeItem', () => {
  it('turns a transfer line into plain words', () => {
    expect(describeItem('Shinkansen pickup (Hotel → Station) | Private(Alphard/Noah x 1)')).toBe('the private car to the station');
    expect(describeItem('Airport pick-up (Airport → Hotel) | Private(Noah x 1)')).toBe('the private car from the airport to the hotel');
    expect(describeItem('Tokyo City Tour - Meiji Jingu Shrine')).toBe('the Tokyo City Tour');
  });
});

describe('Ask about this', () => {
  it('adds séance questions to the message, once each', () => {
    const s = buildSeance(a, b);
    const session = newSession(b);
    const plain = buildAskMessage(session)!;
    const withAsks = buildAskMessage(session, [...s.questions, ...s.questions])!;
    for (const q of s.questions) {
      expect(withAsks).toContain(q);
      expect(withAsks.split(q).length - 1).toBe(1);
    }
    expect(withAsks.length).toBeGreaterThan(plain.length);
  });

  it('is unchanged without séance questions', () => {
    const session = newSession(b);
    expect(buildAskMessage(session, [])).toBe(buildAskMessage(session));
  });

  it('still produces a message when only séance questions remain', () => {
    let session = newSession(b);
    session = { ...session, ghosts: session.ghosts.map((x) => ({ ...x, status: 'confirmed-included' as const })) };
    expect(buildAskMessage(session)).toBeNull();
    expect(buildAskMessage(session, ['Is the car included?'])).toContain('1. Is the car included?');
  });
});

describe('deep-link routing', () => {
  it('parses the three deep links', () => {
    expect(parseRoute('#scan=a')).toEqual({ view: 'scan', which: 'a' });
    expect(parseRoute('#scan=b')).toEqual({ view: 'scan', which: 'b' });
    expect(parseRoute('#scan=c')).toEqual({ view: 'scan', which: 'c' });
    expect(parseRoute('#seance')).toEqual({ view: 'seance' });
  });

  it('is tolerant of case and a slash, and falls back to the landing page', () => {
    expect(parseRoute('#SEANCE')).toEqual({ view: 'seance' });
    expect(parseRoute('#/scan=A')).toEqual({ view: 'scan', which: 'a' });
    for (const h of ['', '#', '#scan=d', '#scan=', '#nope', '#seance=1', '#total-panel']) {
      expect(parseRoute(h)).toEqual({ view: 'landing' });
    }
  });

  it('routeHash round-trips', () => {
    for (const r of [{ view: 'seance' }, { view: 'scan', which: 'a' }, { view: 'scan', which: 'b' }, { view: 'scan', which: 'c' }, { view: 'landing' }] as const) {
      expect(parseRoute(routeHash(r))).toEqual(r);
    }
  });
});

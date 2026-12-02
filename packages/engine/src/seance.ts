/**
 * seance.ts – Quote Séance, pure logic.
 * Turns the engine's diff into a day-by-day timeline, a plain-English summary
 * and questions for the agency. No money maths here: the amount comes from the
 * engine's diff (headline paise), and every sentence is built from diff data.
 */
import { diffQuotes, isTermsSentence } from './diff.js';
import type { DiffItem, QuoteDiff } from './diff.js';
import { formatINR } from './money.js';
import { parseHeadline } from './headline.js';
import type { Headline, HeadlineBasis } from './headline.js';
import { parseOccupancy } from './occupancy.js';

export interface QuoteIn {
  header: { headline: string; duration?: string; travellers?: string; roomType?: string };
  itinerary?: Array<{ day: number; type: string; text: string }>;
}

export type Mark = 'same' | 'vanished' | 'moved' | 'changed' | 'added';

export interface TimelineEntry {
  text: string;
  type: string;
  mark: Mark;
  /** moved: where the item sits in the other quote */
  fromDay?: number;
  toDay?: number;
  /** changed: the text on the other side */
  otherText?: string;
}

export interface TimelineDay {
  day: number;
  a: TimelineEntry[];
  b: TimelineEntry[];
}

export interface Summary {
  /** The page headline, e.g. "Quote B is ₹6,325 per person cheaper. Here is what vanished." */
  headline: string;
  /** Sentences of the summary card, in order. */
  sentences: string[];
}

export interface Seance {
  /** The quotes match line for line and state the same headline price. */
  identical: boolean;
  /** False when the price difference compares unlike things (different length of stay or party) or cannot be computed. */
  likeForLike: boolean;
  /** Plain sentences explaining why a difference is hidden or not like for like. Empty when nothing is off. */
  warnings: string[];
  /** How the two headlines state their price, when they agree. */
  basis: HeadlineBasis;
  diff: QuoteDiff;
  /** a minus b, in paise. Positive means Quote B is cheaper. null when a headline is missing. */
  differencePaise: number | null;
  timeline: TimelineDay[];
  summary: Summary;
  /** One question per vanished or moved item, for the message to the agency. */
  questions: string[];
}

type Item = { day: number; type: string; text: string };

// ── Text helpers ──────────────────────────────────────────────────────────────

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const short = (s: string, n = 80): string => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** Short name of an item: the words before " - " or " (". */
export function shortName(text: string): string {
  const head = text.split(/\s+-\s+|\s*\(/)[0] ?? text;
  return short(head.trim() || text, 60);
}

const TRANSFER = /^(.*?)\s*\(\s*(.+?)\s*→\s*(.+?)\s*\)\s*\|\s*(private|shared)\b/i;

/** "the private car to the station" for a transfer line, otherwise "the <short name>". */
export function describeItem(text: string): string {
  const m = TRANSFER.exec(text);
  if (m && m[2] && m[3] && m[4]) {
    const from = m[2].trim().toLowerCase();
    const to = m[3].trim().toLowerCase();
    const kind = m[4].toLowerCase() === 'private' ? 'private car' : 'shared transfer';
    return from === 'hotel' ? `the ${kind} to the ${to}` : `the ${kind} from the ${from} to the ${to}`;
  }
  return `the ${shortName(text)}`;
}

const isLeisureDay = (text: string): boolean => /^leisure day\b/i.test(text.trim());

/** A day is a checkout day when a check-out line is listed, or the stay moves to a second hotel. */
export function isCheckoutDay(items: Item[], day: number): boolean {
  const today = items.filter((i) => i.day === day);
  if (today.some((i) => /check.?out/i.test(i.text))) return true;
  const hotels = new Set(today.filter((i) => i.type === 'hotel').map((i) => norm(i.text)));
  return hotels.size >= 2;
}

function overlap(x: string, y: string): number {
  const a = new Set(norm(x).split(' '));
  const b = new Set(norm(y).split(' '));
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.max(a.size + b.size - n, 1);
}

// ── Timeline ──────────────────────────────────────────────────────────────────

function buildTimeline(a: Item[], b: Item[], items: DiffItem[]): TimelineDay[] {
  const ea: TimelineEntry[] = a.map((i) => ({ text: i.text, type: i.type, mark: 'same' }));
  const eb: TimelineEntry[] = b.map((i) => ({ text: i.text, type: i.type, mark: 'same' }));
  const usedA = new Set<number>();
  const usedB = new Set<number>();

  const claim = (list: Item[], used: Set<number>, day: number, text: string, fuzzy = false): number => {
    let best = -1;
    let bestScore = -1;
    list.forEach((it, idx) => {
      if (used.has(idx) || it.day !== day) return;
      const score = it.text === text ? 2 : fuzzy ? overlap(it.text, text) : -1;
      if (score > bestScore) {
        best = idx;
        bestScore = score;
      }
    });
    if (best >= 0 && bestScore >= 0) used.add(best);
    return bestScore >= 0 ? best : -1;
  };

  for (const d of items) {
    if (d.kind === 'removed') {
      const i = claim(a, usedA, d.day, d.text);
      if (i >= 0) ea[i] = { ...ea[i]!, mark: 'vanished' };
    } else if (d.kind === 'added') {
      const i = claim(b, usedB, d.day, d.text);
      if (i >= 0) eb[i] = { ...eb[i]!, mark: 'added' };
    } else if (d.kind === 'changed') {
      const i = claim(a, usedA, d.day, d.text);
      const j = claim(b, usedB, d.day, d.newText ?? d.text);
      if (i >= 0) ea[i] = { ...ea[i]!, mark: 'changed', otherText: d.newText ?? d.text };
      if (j >= 0) eb[j] = { ...eb[j]!, mark: 'changed', otherText: d.text };
    } else {
      const from = d.fromDay ?? d.day;
      const i = claim(a, usedA, from, d.newText ? d.newText : d.text, d.newText !== undefined);
      const j = claim(b, usedB, d.day, d.newText ?? d.text);
      if (i >= 0) ea[i] = { ...ea[i]!, mark: 'moved', fromDay: from, toDay: d.day };
      if (j >= 0) eb[j] = { ...eb[j]!, mark: 'moved', fromDay: from, toDay: d.day };
    }
  }

  const days = new Set<number>([...a.map((i) => i.day), ...b.map((i) => i.day)]);
  return [...days]
    .sort((x, y) => x - y)
    .map((day) => ({
      day,
      a: ea.filter((_, idx) => a[idx]!.day === day),
      b: eb.filter((_, idx) => b[idx]!.day === day),
    }));
}

// ── Summary and questions ─────────────────────────────────────────────────────

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const BASIS_PHRASE: Record<HeadlineBasis, string> = {
  'per-person': ' per person',
  'per-couple': ' per couple',
  total: ' in total',
  unknown: '',
};

export function headlineFor(paise: number | null, anyVanished: boolean, basis: HeadlineBasis = 'per-person'): string {
  if (paise === null) return 'These quotes have no comparable headline price. Here is what differs.';
  if (paise === 0) return 'Quote A and Quote B have the same headline price. Here is what differs.';
  if (paise > 0) {
    return `Quote B is ${formatINR(paise)}${BASIS_PHRASE[basis]} cheaper. ${anyVanished ? 'Here is what vanished.' : 'Here is what changed.'}`;
  }
  return `Quote B is ${formatINR(-paise)}${BASIS_PHRASE[basis]} dearer. Here is what changed.`;
}

const SAVE_SENTENCE: Record<HeadlineBasis, (p: number) => string> = {
  'per-person': (p) => `You save ${formatINR(p)} each.`,
  'per-couple': (p) => `You save ${formatINR(p)} on the price for the couple.`,
  total: (p) => `You save ${formatINR(p)} in total.`,
  unknown: (p) => `The headline price is ${formatINR(p)} lower.`,
};
const COST_SENTENCE: Record<HeadlineBasis, (p: number) => string> = {
  'per-person': (p) => `Quote B costs ${formatINR(p)} more each.`,
  'per-couple': (p) => `Quote B costs ${formatINR(p)} more for the couple.`,
  total: (p) => `Quote B costs ${formatINR(p)} more in total.`,
  unknown: (p) => `The headline price is ${formatINR(p)} higher.`,
};

interface PriceView {
  basis: HeadlineBasis;
  /** Show the amount in the summary as a saving or a cost. */
  showMoney: boolean;
}

function buildSummary(diff: QuoteDiff, a: Item[], b: Item[], view: PriceView): Summary {
  const p = diff.totalDifferencePaise;
  const removed = diff.items.filter((d) => d.kind === 'removed');
  const moved = diff.items.filter((d) => d.kind === 'moved');
  const added = diff.items.filter((d) => d.kind === 'added');
  const sentences: string[] = [];

  if (view.showMoney && p !== null && p > 0) sentences.push(SAVE_SENTENCE[view.basis](p));
  else if (view.showMoney && p !== null && p < 0) sentences.push(COST_SENTENCE[view.basis](-p));

  const lose = removed.map((d) => `${describeItem(d.text)} on Day ${d.day}`);
  const leisure = (d: DiffItem): boolean => isLeisureDay(d.newText ?? d.text);
  const toCheckout = moved.filter((d) => !leisure(d) && isCheckoutDay(b, d.day));
  const checkoutClause = toCheckout.map((d) => `${describeItem(d.newText ?? d.text)} moves onto your checkout day`);

  const parts = [
    lose.length > 0 ? `you lose ${lose.join(' and ')}` : '',
    ...checkoutClause,
  ].filter(Boolean);
  if (parts.length > 0) {
    sentences.push(cap(parts[0]!) + (parts.length > 1 ? `, and ${parts.slice(1).join(', and ')}` : '') + '.');
  }

  const hadLeisure = (day: number): boolean => a.some((i) => i.day === day && isLeisureDay(i.text));
  const freeDays = [...moved, ...added]
    .filter((d) => leisure(d) && !hadLeisure(d.day))
    .map((d) => d.day);
  for (const day of [...new Set(freeDays)]) sentences.push(`Day ${day} becomes a free leisure day.`);

  for (const d of moved) {
    if (leisure(d) || toCheckout.includes(d)) continue;
    sentences.push(`${cap(describeItem(d.newText ?? d.text))} moves from Day ${d.fromDay} to Day ${d.day}.`);
  }
  for (const d of added) {
    if (leisure(d)) continue;
    sentences.push(`Quote B also lists ${describeItem(d.text)} on Day ${d.day}.`);
  }
  if (sentences.length === 0) sentences.push('The two itineraries match.');

  return { headline: headlineFor(p, removed.length > 0, view.basis), sentences };
}

function buildQuestions(diff: QuoteDiff, b: Item[]): string[] {
  const out: string[] = [];
  for (const d of diff.items) {
    if (d.kind === 'removed') {
      out.push(
        `Quote A included "${short(d.text)}" on Day ${d.day}, and Quote B does not list it. Is it still included, and if not, what would it cost to add back?`,
      );
    } else if (d.kind === 'moved') {
      const text = d.newText ?? d.text;
      out.push(
        `In Quote B, "${short(shortName(text))}" moves from Day ${d.fromDay} to Day ${d.day}${isCheckoutDay(b, d.day) ? ', which is the check-out day' : ''}. Does it still run in full, and is anything shortened or cut?`,
      );
    }
  }
  return [...new Set(out)];
}

// ── Public entry ──────────────────────────────────────────────────────────────

const nights = (d: string | undefined): number | null => {
  const m = /(\d+)\s*nights?/i.exec(d ?? '');
  return m?.[1] ? parseInt(m[1], 10) : null;
};

const partyKey = (q: QuoteIn): string | null => {
  const t = q.header.travellers;
  if (!t) return null;
  const o = parseOccupancy(t, q.header.roomType ?? '');
  return o.adults === null ? null : `${o.adults}a${o.children}c${o.infants}i`;
};

const BASIS_NAME: Record<HeadlineBasis, string> = {
  'per-person': 'per person',
  'per-couple': 'per couple',
  total: 'as a total',
  unknown: 'without saying for whom',
};

export function buildSeance(qa: QuoteIn, qb: QuoteIn): Seance {
  const a = (qa.itinerary ?? []).filter((i) => !isTermsSentence(i.text));
  const b = (qb.itinerary ?? []).filter((i) => !isTermsSentence(i.text));
  const ha: Headline | null = parseHeadline(qa.header.headline);
  const hb: Headline | null = parseHeadline(qb.header.headline);

  // Compare like with like: never across currencies, never across a different basis.
  const warnings: string[] = [];
  const currencyClash = ha !== null && hb !== null && ha.currency !== hb.currency;
  if (currencyClash) {
    warnings.push(
      `Quote A is in ${ha.currency} and Quote B is in ${hb.currency}. Ghost Fare never converts currencies, so no price difference is shown.`,
    );
  }
  const basisClash = !currencyClash && ha !== null && hb !== null && ha.basis !== 'unknown' && hb.basis !== 'unknown' && ha.basis !== hb.basis;
  if (basisClash) {
    warnings.push(
      `Quote A states its price ${BASIS_NAME[ha.basis]} and Quote B states its price ${BASIS_NAME[hb.basis]}. Ghost Fare never halves or doubles a price, so no price difference is shown.`,
    );
  }
  const na = nights(qa.header.duration);
  const nb = nights(qb.header.duration);
  const unlike: string[] = [];
  if (na !== null && nb !== null && na !== nb) {
    unlike.push(`Quote A is ${na} nights and Quote B is ${nb} nights.`);
  }
  const pa = partyKey(qa);
  const pb = partyKey(qb);
  if (pa !== null && pb !== null && pa !== pb) {
    unlike.push(`Quote A is priced for ${qa.header.travellers?.trim()} and Quote B for ${qb.header.travellers?.trim()}.`);
  }
  const hidden = currencyClash || basisClash;
  if (unlike.length > 0 && !hidden) warnings.push(`${unlike.join(' ')} The price difference is not like for like.`);

  const basis: HeadlineBasis = ha && hb ? (ha.basis !== 'unknown' ? ha.basis : hb.basis) : 'unknown';
  const paiseA = hidden ? null : ha !== null && ha.currency === 'INR' ? ha.paise : null;
  const paiseB = hidden ? null : hb !== null && hb.currency === 'INR' ? hb.paise : null;
  const diff = diffQuotes(
    { itinerary: qa.itinerary ?? [], headlinePaise: paiseA },
    { itinerary: qb.itinerary ?? [], headlinePaise: paiseB },
  );
  const likeForLike = !hidden && unlike.length === 0;

  const sameHeadline =
    ha !== null && hb !== null
      ? ha.paise === hb.paise && ha.currency === hb.currency && ha.basis === hb.basis
      : qa.header.headline.trim() === qb.header.headline.trim();
  const identical = diff.items.length === 0 && a.length === b.length && sameHeadline && likeForLike;

  const summary = buildSummary(diff, a, b, { basis, showMoney: likeForLike });
  if (identical) {
    summary.headline = 'These two quotes are identical.';
    summary.sentences = ['Nothing vanished, moved or changed, and the headline price is the same.'];
  } else if (currencyClash) {
    summary.headline = 'These quotes are in different currencies, so no price difference is shown.';
  } else if (basisClash) {
    summary.headline = 'These quotes state their prices differently, so no price difference is shown.';
  } else if (!likeForLike && diff.totalDifferencePaise !== null) {
    const p = diff.totalDifferencePaise;
    summary.headline =
      p === 0
        ? 'The headline prices match, but the two quotes are not like for like. Here is what differs.'
        : `Quote B’s headline price is ${formatINR(Math.abs(p))} ${p > 0 ? 'lower' : 'higher'}, but the two quotes are not like for like. Here is what differs.`;
  }

  return {
    identical,
    likeForLike,
    warnings,
    basis,
    diff,
    differencePaise: diff.totalDifferencePaise,
    timeline: buildTimeline(a, b, diff.items),
    summary,
    questions: buildQuestions(diff, b),
  };
}

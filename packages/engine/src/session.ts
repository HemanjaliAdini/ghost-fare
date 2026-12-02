/**
 * model.ts – turns an extraction result into ghosts + price components and
 * applies the traveller's answers. All money maths is done by the engine.
 * Everything here is pure so it can be unit-tested.
 */
import { applyRules } from './rules.js';
import { buildTotal, applyConfirmedSoloRate } from './quote.js';
import { parseAmount, formatINR } from './money.js';
import { parseOccupancy } from './occupancy.js';
import { scrubPersonal } from './privacy.js';
import { PEAK_DATES_SENTENCE } from './edge-rules.js';
import { makeGhost, resetGhostCounter } from './ghost.js';
import { mergeGhosts } from './merge.js';
import type { ExtractionResultShape } from './rules.js';
import type {
  Ghost,
  GhostCategory,
  ComponentKey,
  QuoteComponent,
  ComponentState,
  OccupancyInfo,
  TotalResult,
} from './types.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CandidateGhostIn {
  category: GhostCategory;
  sourceText: string;
  sliceIndex: number;
  reason?: string;
}

export type Extraction = ExtractionResultShape & {
  header: ExtractionResultShape['header'] & { duration?: string };
  candidateGhosts: CandidateGhostIn[];
  pricedLines: Array<{ label: string; amountAsWritten: string; sliceIndex?: number }>;
};

/** One place in the quote a ghost points at. */
export interface GhostSource {
  /** Exact wording as extracted. */
  text: string;
  /** Page the wording was found on, per the extraction. null when unknown. */
  pageHint: number | null;
}

export interface UiGhost extends Ghost {
  /** Page the first source was found on, per the extraction. null when unknown. */
  pageHint: number | null;
  /**
   * Every place in the quote this ghost points at, in order. `sourceText` is the first one.
   * Ghosts that ask the same question are merged into one ghost with several sources (merge.ts).
   */
  sources: GhostSource[];
  /** Counts towards "Ask the agency" while open. */
  priceAffecting: boolean;
  /** Short text label shown on the ghost. */
  label: string;
  /** What the traveller recorded (never used as maths unless it is a component). */
  note: string | null;
  /** The agency's reply was unclear. The ghost stays open. */
  unclear: boolean;
}

export interface Session {
  ghosts: UiGhost[];
  components: QuoteComponent[];
  occupancy: OccupancyInfo;
  /** How many travellers the quote's price is for (to undo a land answer). */
  sharedFor: number;
}

export type Answer =
  | { kind: 'amount'; paise: number }
  | { kind: 'included' }
  | { kind: 'unclear' }
  | { kind: 'reset' };

// ── Labels and wording ────────────────────────────────────────────────────────

export const CATEGORY_LABEL: Record<GhostCategory, string> = {
  occupancy: 'Shared-room price',
  'missing-leg': 'Journey not priced',
  excluded: 'Not included',
  'vague-substitute': '"Or similar"',
  'conditional-charge': 'Possible surcharge',
  'price-volatility': 'Price may change',
  'tax-treatment': 'Tax unclear',
  'refund-risk': 'Refund risk',
  contradiction: 'Quote disagrees',
};

const DEFAULT_REASON: Record<GhostCategory, string> = {
  occupancy:
    'This price is for more than one traveller sharing a room. A solo price is not half of it and has not been stated.',
  'missing-leg': 'The quote mentions a journey but does not show a ticket or price for it.',
  excluded: 'The quote lists this as not included, so it may be an extra cost.',
  'vague-substitute': 'The quote allows a different hotel or service from the one named.',
  'conditional-charge': 'An extra charge may apply depending on time or usage.',
  'price-volatility': 'The quote says the price can change after you receive it.',
  'tax-treatment': 'A tax or fee amount is not itemised, so the total cannot be checked.',
  'refund-risk': 'Some or all of what you pay may not come back if plans change.',
  contradiction: 'Two statements in the quote do not agree.',
};

const COMPONENT_LABEL: Record<ComponentKey, string> = {
  land: 'Land package (one adult, single room)',
  airfare: 'International airfare',
  visa: 'Visa',
  gst: 'GST',
  tcs: 'TCS (recoverable when you file your income tax return)',
  transfers: 'Transfers',
  tickets: 'Train tickets',
};
export const componentLabel = (k: ComponentKey): string => COMPONENT_LABEL[k];

const COMPONENT_SHORT: Record<ComponentKey, string> = {
  land: 'Land package',
  airfare: 'Airfare',
  visa: 'Visa',
  gst: 'GST',
  tcs: 'TCS (recoverable)',
  transfers: 'Transfers',
  tickets: 'Train tickets',
};
/** A label that fits one line in the True total table. The long label stays available as a tooltip. */
export const componentShortLabel = (k: ComponentKey): string => COMPONENT_SHORT[k];

const ASK_ABOUT: Record<ComponentKey, string> = {
  land: 'the land package price for one adult in a single room',
  airfare: 'whether international airfare is included, and its price if not',
  visa: 'the visa fee for one adult, with the consulate fee, VFS fee and your service charge shown separately',
  gst: 'the GST amount for a solo booking',
  tcs: 'the TCS amount for a solo booking',
  transfers: 'whether all transfers are included',
  tickets: 'whether the train tickets (for example the Shinkansen) are included, and their price if not',
};

const short = (s: string, n = 90): string => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

function questionFor(category: GhostCategory, key: ComponentKey | null, text: string): string {
  if (key !== null) return `Could you confirm ${ASK_ABOUT[key]}?`;
  switch (category) {
    case 'excluded':
      return `Will this add to my cost: "${short(text)}"? If so, how much?`;
    case 'vague-substitute':
      return `Which hotel will I actually stay in, and how is it guaranteed to match "${short(text, 60)}"?`;
    case 'conditional-charge':
      return `Will this charge apply to my itinerary: "${short(text)}"? If so, how much?`;
    case 'price-volatility':
      return 'Is the price fixed once I pay, and what exactly could change it afterwards?';
    case 'refund-risk':
      return `What would I get back if I cancelled at each stage ("${short(text, 70)}")?`;
    case 'contradiction':
      return `Could you clarify this: "${short(text)}"?`;
    default:
      return `Could you clarify this line: "${short(text)}"?`;
  }
}

// ── Mapping a ghost to a price component ──────────────────────────────────────

export function componentFor(category: GhostCategory, text: string): ComponentKey | null {
  const t = text.toLowerCase();
  if (category === 'occupancy') return 'land';
  if (category === 'missing-leg') return /shinkansen|train|station|rail/.test(t) ? 'tickets' : 'transfers';
  if (category === 'excluded' && /air\s?fare|flight/.test(t)) return 'airfare';
  if (category === 'tax-treatment') {
    if (/visa/.test(t)) return 'visa';
    if (/\btcs\b/.test(t)) return 'tcs';
    return 'gst';
  }
  return null;
}

const NOT_PRICE_AFFECTING: ReadonlySet<GhostCategory> = new Set(['refund-risk', 'vague-substitute']);

const normText = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ── Building a session ────────────────────────────────────────────────────────

function toUi(g: Ghost, pageHint: number | null): UiGhost {
  return {
    ...g,
    pageHint,
    sources: [{ text: g.sourceText, pageHint }],
    priceAffecting: !NOT_PRICE_AFFECTING.has(g.category),
    label: CATEGORY_LABEL[g.category],
    note: null,
    unclear: false,
  };
}

export function buildGhosts(ex: Extraction): UiGhost[] {
  resetGhostCounter();
  const out: UiGhost[] = [];
  const seen = new Set<string>();

  for (const c of ex.candidateGhosts) {
    const key = `${c.category}|${normText(c.sourceText)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const componentKey = componentFor(c.category, c.sourceText);
    out.push(
      toUi(
        makeGhost({
          category: c.category,
          sourceText: c.sourceText,
          reason: c.reason && c.reason.length > 25 ? c.reason : DEFAULT_REASON[c.category],
          question: questionFor(c.category, componentKey, c.sourceText),
          componentKey,
        }),
        c.sliceIndex,
      ),
    );
  }

  // Deterministic rule ghosts: keep those that add something new.
  for (const r of applyRules(ex)) {
    if (r.rule !== undefined) {
      // Edge-case rules (R1.x, R2.3) name their own component and cite narrow wording.
      // They are only dropped when a ghost of the same category has the same wording,
      // and the peak-dates rule merges into an existing price-volatility ghost.
      if (r.rule === 'R1.9') {
        const at = out.findIndex((o) => o.category === 'price-volatility');
        if (at >= 0) {
          const o = out[at]!;
          out[at] = {
            ...o,
            reason: o.reason.includes(PEAK_DATES_SENTENCE) ? o.reason : `${o.reason} ${PEAK_DATES_SENTENCE}`,
            rule: o.rule ?? 'R1.9',
          };
          continue;
        }
      }
      const wording = normText(r.sourceText);
      if (out.some((o) => o.category === r.category && normText(o.sourceText) === wording)) continue;
      out.push(toUi(r, null));
      continue;
    }
    const componentKey = componentFor(r.category, r.sourceText);
    const dup = out.some(
      (o) =>
        o.category === r.category &&
        ((componentKey !== null && o.componentKey === componentKey && r.category !== 'occupancy') ||
          normText(o.sourceText).includes(normText(r.sourceText)) ||
          normText(r.sourceText).includes(normText(o.sourceText))),
    );
    if (dup) continue;
    out.push(
      toUi({ ...r, componentKey, question: r.question || questionFor(r.category, componentKey, r.sourceText) }, null),
    );
  }
  return mergeGhosts(out);
}

export function buildComponents(ex: Extraction, ghosts: UiGhost[]): QuoteComponent[] {
  const keys = new Set<ComponentKey>(['land']);
  for (const g of ghosts) if (g.componentKey) keys.add(g.componentKey);
  for (const p of ex.pricedLines) {
    if (/\bgst\b/i.test(p.label)) keys.add('gst');
    if (/\btcs\b/i.test(p.label)) keys.add('tcs');
    if (/\bvisa\b/i.test(p.label)) keys.add('visa');
  }
  const order: ComponentKey[] = ['land', 'gst', 'tcs', 'visa', 'airfare', 'tickets', 'transfers'];
  return order
    .filter((k) => keys.has(k))
    .map((k) => ({ key: k, label: COMPONENT_LABEL[k], state: { kind: 'unknown' as const } }));
}

/** The amount of the first priced line whose label matches, as paise, or null. */
function quotedAmount(ex: Extraction, label: RegExp): number | null {
  for (const p of ex.pricedLines) {
    if (!label.test(p.label.trim())) continue;
    const a = parseAmount(p.amountAsWritten);
    if (a.ok) return a.paise;
  }
  return null;
}

/**
 * For a quote priced for one traveller, take each component's amount from its own
 * quoted line (Land Cost, GST, TCS, Visa), but only for components no ghost refers
 * to. If the quote has its own "Total Cost" line, the parts must add up to it,
 * otherwise nothing is taken and the total stays pending. Nothing is divided,
 * scaled or guessed here.
 */
function seedFromQuote(ex: Extraction, components: QuoteComponent[], ghosts: UiGhost[]): QuoteComponent[] {
  const blocked = new Set(ghosts.map((g) => g.componentKey).filter((k): k is ComponentKey => k !== null));
  const lines: Partial<Record<ComponentKey, RegExp>> = {
    land: /^land\s+cost\b/i,
    gst: /\bgst\b/i,
    tcs: /\btcs\b/i,
    visa: /\bvisa\b/i,
  };
  const seeds = new Map<ComponentKey, number>();
  for (const c of components) {
    const re = lines[c.key];
    if (!re || blocked.has(c.key)) continue;
    const paise = quotedAmount(ex, re);
    if (paise !== null) seeds.set(c.key, paise);
  }
  const stated = quotedAmount(ex, /^total\s+cost\b/i);
  if (stated !== null) {
    const complete = components.every((c) => seeds.has(c.key));
    const sum = [...seeds.values()].reduce((a, b) => a + b, 0);
    if (!complete || sum !== stated) return components;
  }
  return components.map((c) => (seeds.has(c.key) ? { ...c, state: { kind: 'amount' as const, paise: seeds.get(c.key)! } } : c));
}

export function newSession(ex: Extraction): Session {
  const ghosts = buildGhosts(ex);
  const occ = parseOccupancy(ex.header.travellers, ex.header.roomType);
  const priced = Math.max(occ.adults ?? Number(/(\d+)/.exec(ex.header.travellers)?.[1] ?? '2'), 1);
  let components = buildComponents(ex, ghosts);
  if (priced === 1) components = seedFromQuote(ex, components, ghosts);
  return {
    ghosts,
    components,
    occupancy: { pricedFor: priced, actualCount: 1 },
    sharedFor: priced,
  };
}

// ── Answering ─────────────────────────────────────────────────────────────────

function setComponent(s: Session, key: ComponentKey, a: Answer): Session {
  let components = s.components;
  let occupancy = s.occupancy;
  if (a.kind === 'amount' && key === 'land') {
    // A confirmed solo land rate REPLACES the shared one (rule 5).
    const next = applyConfirmedSoloRate({ components, occupancy }, a.paise);
    components = next.components;
    occupancy = next.occupancy;
  } else {
    const state: ComponentState =
      a.kind === 'amount'
        ? { kind: 'amount', paise: a.paise }
        : a.kind === 'included'
          ? { kind: 'included' }
          : { kind: 'unknown' };
    components = components.map((c) => (c.key === key ? { ...c, state } : c));
    if (key === 'land') {
      occupancy =
        a.kind === 'included'
          ? { pricedFor: s.occupancy.actualCount, actualCount: s.occupancy.actualCount }
          : a.kind === 'reset'
            ? { pricedFor: s.sharedFor, actualCount: s.occupancy.actualCount }
            : occupancy;
    }
  }
  if (key === 'land' && a.kind === 'reset') {
    occupancy = { pricedFor: s.sharedFor, actualCount: s.occupancy.actualCount };
  }
  const note = a.kind === 'amount' ? `Agency said ${formatINR(a.paise)}` : a.kind === 'included' ? 'Agency said it is included' : null;
  return {
    ...s,
    components,
    occupancy,
    ghosts: s.ghosts.map((g) =>
      g.componentKey !== key
        ? g
        : {
            ...g,
            status: a.kind === 'amount' ? 'answered' : a.kind === 'included' ? 'confirmed-included' : 'open',
            unclear: a.kind === 'unclear',
            note,
          },
    ),
  };
}

/** Apply an answer to a ghost. Ghosts linked to a component update that component once (rule 4). */
export function answerGhost(s: Session, ghostId: string, a: Answer): Session {
  const g = s.ghosts.find((x) => x.id === ghostId);
  if (!g) return s;
  if (g.componentKey !== null) {
    if (a.kind === 'unclear') {
      return { ...s, ghosts: s.ghosts.map((x) => (x.componentKey === g.componentKey ? { ...x, unclear: true } : x)) };
    }
    return setComponent(s, g.componentKey, a);
  }
  return {
    ...s,
    ghosts: s.ghosts.map((x) =>
      x.id !== ghostId
        ? x
        : {
            ...x,
            status: a.kind === 'amount' ? 'answered' : a.kind === 'included' ? 'confirmed-included' : 'open',
            unclear: a.kind === 'unclear',
            note: a.kind === 'amount' ? `Agency said ${formatINR(a.paise)}` : a.kind === 'included' ? 'Agency said it is not an extra cost' : a.kind === 'reset' ? null : x.note,
          },
    ),
  };
}

export function answerComponent(s: Session, key: ComponentKey, a: Answer): Session {
  if (!s.components.some((c) => c.key === key)) return s;
  return setComponent(s, key, a);
}

export function computeTotal(s: Session): TotalResult {
  return buildTotal({ components: s.components, occupancy: s.occupancy }).total;
}

/**
 * Parse a rupee amount typed by the traveller into paise, or null if invalid.
 * Accepts "150000", "1,50,000", "1.5 lakh", "150k", "₹1,50,000/-", "Rs. 150000".
 * See parseAmount for the message that explains a rejection.
 */
export function parseRupees(raw: string): number | null {
  const a = parseAmount(raw);
  return a.ok ? a.paise : null;
}

// ── Counting and the message to the agency ────────────────────────────────────

export const openGhosts = (s: Session): UiGhost[] => s.ghosts.filter((g) => g.status === 'open');

/** `extra` holds questions added from the Séance (vanished or moved items). */
export function buildAskMessage(s: Session, extra: readonly string[] = []): string | null {
  const open = openGhosts(s).filter((g) => g.priceAffecting);
  if (open.length === 0 && extra.length === 0) return null;
  const lines: string[] = [];
  const doneKeys = new Set<ComponentKey>();
  for (const g of open) {
    if (g.componentKey !== null) {
      if (doneKeys.has(g.componentKey)) continue;
      doneKeys.add(g.componentKey);
    }
    const q = scrubPersonal(g.question);
    if (!lines.includes(q)) lines.push(q);
  }
  for (const raw of extra) {
    const q = scrubPersonal(raw);
    if (!lines.includes(q)) lines.push(q);
  }
  return [
    'Hello, thank you for the quote. I am travelling alone (one adult, single room), so I would like to check a few things before I pay:',
    '',
    ...lines.map((q, i) => `${i + 1}. ${q}`),
    '',
    'Could you reply with the amounts, or tell me where an item is already included? Thank you.',
  ].join('\n');
}

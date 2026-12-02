/**
 * edge-rules.ts – deterministic rules for what real travellers to Japan report
 * as surprises (R1.1 to R1.11 in .kiro/specs/edge-cases/requirements.md).
 *
 * Every rule is a pure function of the extraction. A rule needs evidence in the
 * quote: wording that triggers it, or a clear absence given what is present. A
 * rule never states an amount of its own. Text in a ghost is fixed wording plus
 * spans copied from the quote, so a ghost never shows a price the quote does not.
 *
 * Each ghost carries `rule` (for example "R1.1"), the narrowest exact wording
 * that triggers it as `sourceText`, and an explicit component key.
 */
import { makeGhost } from './ghost.js';
import type { Ghost, GhostCategory, ComponentKey } from './types.js';
import type { ExtractionResultShape } from './rules.js';

type Shape = ExtractionResultShape;
type Item = NonNullable<Shape['itinerary']>[number];

// ── Helpers ───────────────────────────────────────────────────────────────────

function edge(
  rule: string,
  category: GhostCategory,
  componentKey: ComponentKey | null,
  sourceText: string,
  title: string,
  detail: string,
  question: string,
): Ghost {
  return makeGhost({
    category,
    sourceText,
    reason: detail ? `${title}. ${detail}` : `${title}.`,
    question,
    componentKey,
    rule,
  });
}

const items = (r: Shape): Item[] => r.itinerary ?? [];
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();
const head = (text: string): string => clean(text.split(/\s*\|\s*/)[0] ?? text);
const nameOf = (text: string): string => {
  const h = clean(text.split(/\s+-\s+|\s*\|\s*/)[0] ?? text);
  return h.length > 60 ? h.slice(0, 59).trimEnd() + '…' : h;
};

/** Every line of terms in the quote. */
function termLines(r: Shape): string[] {
  return [...r.terms.exclusions, ...r.terms.surcharges, ...(r.terms.cancellation ?? [])];
}

/** Everything the quote says, as separate lines. */
function allLines(r: Shape): string[] {
  return [
    r.header.travellers,
    r.header.roomType,
    r.header.headline,
    ...r.header.inclusions,
    ...(r.marketingClaims ?? []),
    ...r.pricedLines.map((l) => l.label),
    ...items(r).map((i) => i.text),
    ...(r.dayTitles ?? []).map((t) => t.title),
    ...termLines(r),
  ];
}

function firstMatch(lines: string[], re: RegExp): { line: string; span: string } | null {
  for (const line of lines) {
    const m = re.exec(line);
    if (m) return { line, span: clean(m[0]) };
  }
  return null;
}

const anyLine = (lines: string[], re: RegExp): boolean => lines.some((l) => re.test(l));

// ── R1.1 Meals beyond breakfast ───────────────────────────────────────────────

const GENERIC_MEALS = /meals?\s+as\s+per\s+itinerary/i;
const OTHER_MEALS_IN_INCLUSIONS = /\b(?:lunch(?:es)?|dinners?|full\s+board|half\s+board|all\s+meals)\b/i;

export function ruleMealsBeyondBreakfast(r: Shape): Ghost[] {
  const meals = items(r).filter((i) => i.type === 'meal' && !GENERIC_MEALS.test(i.text));
  if (meals.length === 0) return [];
  if (meals.some((m) => !/breakfast/i.test(m.text))) return [];
  if (anyLine(r.header.inclusions, OTHER_MEALS_IN_INCLUSIONS)) return [];
  const first = meals.find((m) => /breakfast/i.test(m.text));
  if (!first) return [];
  return [
    edge(
      'R1.1',
      'excluded',
      null,
      head(first.text),
      'Lunches and dinners are not included',
      'The day-by-day plan lists breakfast as the only meal. Lunches and dinners are not mentioned, apart from any meal a tour line names as included.',
      'Which meals besides breakfast are included, if any, and can you list the lunches and dinners day by day?',
    ),
  ];
}

// ── R1.2 Attraction tickets ───────────────────────────────────────────────────

const ATTRACTION =
  /\b(?:tour|sky\s?deck|skytree|tower|observation|museum|aquarium|zoo|park|disney\w*|universal|studios?|team\s?lab|castle|cruise|ropeway|cable\s?car|gondola|observatory)\b/i;
const TICKETS_INCLUDED =
  /\b(?:tickets?|entry|entrance|admission)\b[^.;)]{0,25}\bincluded\b|\bincluded\b[^.;)]{0,15}\b(?:tickets?|entry|entrance|admission)\b/i;

export function ruleAttractionTickets(r: Shape): Ghost[] {
  const byDay = new Map<number, Item[]>();
  for (const i of items(r)) {
    if (i.type !== 'activity') continue;
    if (!ATTRACTION.test(i.text) || TICKETS_INCLUDED.test(i.text)) continue;
    byDay.set(i.day, [...(byDay.get(i.day) ?? []), i]);
  }
  const out: Ghost[] = [];
  for (const [day, group] of [...byDay.entries()].sort((a, b) => a[0] - b[0])) {
    const names = [...new Set(group.map((i) => nameOf(i.text)))];
    const list = names.join('; ');
    out.push(
      edge(
        'R1.2',
        'excluded',
        null,
        names[0] ?? nameOf(group[0]!.text),
        'Entry tickets may be extra',
        `The quote names ${list} on Day ${day} and does not say that tickets or entry are included.`,
        `Are entry tickets for ${list} on Day ${day} included in the price? If not, which ones are extra?`,
      ),
    );
  }
  return out;
}

// ── R1.3 Large luggage on the bullet train ────────────────────────────────────

const TRAIN_LEG = /\b(?:shinkansen|bullet\s*train)\b/i;
const LUGGAGE = /luggage|suitcase|takkyu?-?bin|yamato|forwarding|porter|baggage\s+(?:forward|transfer|handling|delivery)/i;

export function ruleLuggageOnBulletTrain(r: Shape): Ghost[] {
  const leg = items(r).find((i) => TRAIN_LEG.test(i.text));
  if (!leg) return [];
  if (anyLine(allLines(r), LUGGAGE)) return [];
  return [
    edge(
      'R1.3',
      'conditional-charge',
      null,
      head(leg.text),
      'Large suitcases can need a reserved luggage seat on the bullet train, or forwarding',
      'The quote has a bullet-train journey and says nothing about luggage handling or luggage forwarding.',
      'Does the agency arrange luggage forwarding between cities? If not, who books the luggage seat for large suitcases on the bullet train?',
    ),
  ];
}

// ── R1.4 Backtracking ─────────────────────────────────────────────────────────

const CITY = "([\\p{L}][\\p{L}'-]*(?:\\s+(?!and\\b|with\\b|by\\b|via\\b|for\\b|to\\b|city\\b|day\\b|tour\\b)[\\p{L}][\\p{L}'-]*)?)";
const ARRIVE = new RegExp(`^\\s*(?:arrival|arrive|arriving)\\s+(?:in|at|into)\\s+${CITY}`, 'iu');
const MOVE = new RegExp(`^\\s*(?:transfer|travel|drive|train|fly|proceed|move|return|back|journey)(?:\\s+back)?\\s+to\\s+${CITY}`, 'iu');
const DEPART = new RegExp(`^\\s*departure\\s+from\\s+${CITY}`, 'iu');
const AIRPORT_LINE = new RegExp(`^\\s*${CITY}\\s+(?:international\\s+)?airport\\s+pick-?up\\s*\\(\\s*(airport|hotel)\\s*→`, 'iu');
const TRAIN_OR_FLIGHT = /\b(?:shinkansen|bullet\s*train|train|rail|flight)\b/i;

interface CityEvent {
  day: number;
  kind: 'arrive' | 'move' | 'depart';
  city: string;
  text: string;
}

function cityEvents(r: Shape): CityEvent[] {
  const ev: CityEvent[] = [];
  for (const t of r.dayTitles ?? []) {
    const a = ARRIVE.exec(t.title);
    const m = MOVE.exec(t.title);
    const d = DEPART.exec(t.title);
    if (a?.[1]) ev.push({ day: t.day, kind: 'arrive', city: a[1], text: clean(t.title) });
    else if (d?.[1]) ev.push({ day: t.day, kind: 'depart', city: d[1], text: clean(t.title) });
    else if (m?.[1]) ev.push({ day: t.day, kind: 'move', city: m[1], text: clean(t.title) });
  }
  for (const i of items(r)) {
    const m = AIRPORT_LINE.exec(i.text);
    if (!m?.[1] || !m[2]) continue;
    ev.push({ day: i.day, kind: m[2].toLowerCase() === 'airport' ? 'arrive' : 'depart', city: m[1], text: head(i.text) });
  }
  return ev.sort((x, y) => x.day - y.day);
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function ruleBacktracking(r: Shape): Ghost[] {
  const events = cityEvents(r);
  const stays: Array<{ city: string; day: number; text: string }> = [];
  for (const e of events) {
    if (e.kind === 'depart') continue;
    const last = stays[stays.length - 1];
    if (last && same(last.city, e.city)) continue;
    stays.push({ city: e.city, day: e.day, text: e.text });
  }
  const departure = [...events].reverse().find((e) => e.kind === 'depart');
  const hasTrainThatDay = (day: number): boolean => items(r).some((i) => i.day === day && TRAIN_OR_FLIGHT.test(i.text));
  const out: Ghost[] = [];
  let revisitedDeparture = false;

  // The trip returns to a city it already left (Tokyo → Osaka → Tokyo).
  for (let k = 2; k < stays.length; k++) {
    const to = stays[k]!;
    const prev = stays[k - 1]!;
    if (!stays.slice(0, k - 1).some((s) => same(s.city, to.city))) continue;
    if (departure && same(departure.city, to.city)) revisitedDeparture = true;
    if (hasTrainThatDay(to.day)) continue;
    out.push(backtrackGhost(to.text, prev.city, to.city));
  }

  // The trip ends in a city it already left, from somewhere else.
  const last = stays[stays.length - 1];
  if (departure && last && !same(departure.city, last.city) && !revisitedDeparture) {
    const visitedBefore = stays.slice(0, -1).some((s) => same(s.city, departure.city));
    if (visitedBefore && !hasTrainThatDay(departure.day)) {
      out.push(backtrackGhost(departure.text, last.city, departure.city));
    }
  }
  return out;
}

function backtrackGhost(source: string, from: string, to: string): Ghost {
  return edge(
    'R1.4',
    'missing-leg',
    'tickets',
    source,
    'Return journey between cities is not priced',
    `The itinerary visits ${to}, moves on and comes back to ${to}. The journey from ${from} back to ${to} is implied but has no ticket or price in the quote.`,
    `Is the journey from ${from} back to ${to} included? If not, which train or transfer is planned and what does it cost?`,
  );
}

// ── R1.5 Local accommodation tax ──────────────────────────────────────────────

const ACCOMMODATION_TAX = /\b(?:city|accommodation|hotel|lodging|local|occupancy|bath|onsen)\s+tax(?:es)?\b/i;

export function ruleAccommodationTax(r: Shape): Ghost[] {
  const hotel = items(r).find((i) => i.type === 'hotel' && !/check[\s-]?(?:in|out)/i.test(i.text));
  if (!hotel) return [];
  if (anyLine(allLines(r), ACCOMMODATION_TAX)) return [];
  return [
    edge(
      'R1.5',
      'conditional-charge',
      null,
      head(hotel.text),
      'Local accommodation tax may be charged at check-in',
      'The quote lists hotels and says nothing about city or accommodation tax.',
      'Is any local accommodation tax included in the price, or will it be charged at the hotel?',
    ),
  ];
}

// ── R1.6 Travel insurance ─────────────────────────────────────────────────────

const INSURANCE = /travel\s+insurance|insurance/i;

export function ruleTravelInsurance(r: Shape): Ghost[] {
  if (anyLine(r.header.inclusions, /insurance/i)) return [];
  const excluded = firstMatch(r.terms.exclusions, INSURANCE);
  if (!excluded && anyLine(allLines(r), INSURANCE)) return [];
  return [
    edge(
      'R1.6',
      'excluded',
      null,
      excluded ? excluded.span : 'Travel insurance not mentioned',
      'Travel insurance is not included',
      excluded
        ? 'The quote lists travel insurance among the items it does not cover.'
        : 'The quote does not mention travel insurance.',
      'Is travel insurance included? If not, can you quote it separately and say what it covers?',
    ),
  ];
}

// ── R1.7 What the visa amount covers ──────────────────────────────────────────

const VISA_PROCESS =
  /\bvfs\b|application\s+cent(?:re|er)|service\s+charge|\bdocuments?\b|personal(?:ly)?\s+(?:visit|appear)|biometric|appointment|embassy|consulate/i;

export function ruleVisaProcess(r: Shape): Ghost[] {
  const inclusion = r.header.inclusions.find((i) => /visa/i.test(i));
  if (!inclusion) return [];
  // A priced visa line is covered by ruleVisa (no second ghost for the same thing).
  if (r.pricedLines.some((l) => /visa/i.test(l.label))) return [];
  if (anyLine(allLines(r), VISA_PROCESS)) return [];
  return [
    edge(
      'R1.7',
      'tax-treatment',
      'visa',
      clean(inclusion),
      'The visa process is not described',
      'The quote lists the visa as included but does not say what that covers: the application centre service charge, document handling, or the applicant’s own visit to the centre.',
      'What does the visa inclusion cover? Does the applicant need to visit the application centre in person, and which documents are needed?',
    ),
  ];
}

// ── R1.8 Cash and card costs ──────────────────────────────────────────────────

const CASH_CARD =
  /\bforex\b|foreign\s+exchange|\bpayments?\b|personal\s+expenses|expenses\s+of\s+(?:a\s+)?personal\s+nature/i;

export function ruleCashAndCard(r: Shape): Ghost[] {
  const hit = firstMatch(termLines(r), CASH_CARD);
  if (!hit) return [];
  return [
    edge(
      'R1.8',
      'conditional-charge',
      null,
      hit.span,
      'Card markup, ATM fees and cash-only places are not covered',
      `The quote leaves “${hit.span}” outside the package. Many temples, buses and small restaurants take cash only, and card or cash-withdrawal fees are paid by the traveller.`,
      'Does the package cover any payment costs on the trip, such as a travel card or a cash allowance, or do card and ATM fees stay with me?',
    ),
  ];
}

// ── R1.9 Peak dates ───────────────────────────────────────────────────────────

const PRICE_MAY_CHANGE = /subject\s+to\s+(?:change|increase)(?:\s+\S+){0,3}|may\s+(?:change|vary|increase)|can\s+change|fluctuat\w*/i;
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const A_DATE = new RegExp(
  `\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\b|\\b${MONTH}\\s+20\\d\\d\\b|\\b20\\d\\d\\b|\\b\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}\\b`,
  'i',
);
export const PEAK_DATES_SENTENCE =
  'This price may not hold for peak dates (cherry blossom, autumn, New Year), and nothing in the quote fixes the travel dates.';

export function rulePeakDates(r: Shape): Ghost[] {
  const hit = firstMatch([...r.terms.surcharges, ...r.terms.exclusions, ...(r.marketingClaims ?? [])], PRICE_MAY_CHANGE);
  if (!hit) return [];
  const notTerms = [
    r.header.travellers,
    r.header.roomType,
    r.header.headline,
    ...r.header.inclusions,
    ...r.pricedLines.map((l) => `${l.label} ${l.amountAsWritten}`),
    ...items(r).map((i) => i.text),
    ...(r.dayTitles ?? []).map((t) => t.title),
  ];
  if (anyLine(notTerms, A_DATE)) return [];
  return [
    edge(
      'R1.9',
      'price-volatility',
      null,
      hit.span,
      'This price may not hold for peak dates (cherry blossom, autumn, New Year)',
      'The quote says the price can change and does not fix the travel dates.',
      'Is this price fixed for my travel dates, and does it change for peak dates such as cherry blossom, autumn or New Year?',
    ),
  ];
}

// ── R1.10 Shopping stops ──────────────────────────────────────────────────────

const SHOP_STOP =
  /shopping\s+stops?|shop\s+visits?|souvenir\s+(?:stops?|shops?)|shopping\s+visits?|(?:factory|emporium)\s+visits?/i;

export function ruleShoppingStops(r: Shape): Ghost[] {
  const hit = firstMatch(items(r).map((i) => i.text), SHOP_STOP);
  if (!hit) return [];
  return [
    edge(
      'R1.10',
      'conditional-charge',
      null,
      hit.span,
      'Tour includes shopping stops',
      'Group tours that include shop visits can shorten the sightseeing time. The quote names a shopping stop in a tour.',
      'How many shopping stops does the tour include, how long are they, and can I skip them?',
    ),
  ];
}

// ── R1.11 Disruption refunds ──────────────────────────────────────────────────

const NO_REFUND_UNUSED =
  /no\s+refunds?\s+(?:for|of|on)\s+(?:any\s+)?unused\s+(?:services?|portions?|activit\w*|tours?|nights?)|unused\s+services?\s+(?:will\s+be|are|is)\s+non[- ]?refundable/i;
const TRANSPORT_DEPENDENT = /\b(?:shinkansen|bullet\s*train|train|ferry|cruise|ropeway|cable\s?car|flight|bus)\b/i;

export function ruleDisruptionRefund(r: Shape): Ghost[] {
  const clause = firstMatch(termLines(r), NO_REFUND_UNUSED);
  if (!clause) return [];
  const kinds = new Set<string>();
  for (const i of items(r)) {
    const m = TRANSPORT_DEPENDENT.exec(i.text);
    if (m) kinds.add(m[0].toLowerCase().replace(/\s+/g, ' '));
  }
  if (kinds.size === 0) return [];
  const line = clean(clause.line);
  const source = line.length > 120 ? clause.span : line;
  return [
    edge(
      'R1.11',
      'refund-risk',
      null,
      source,
      'If trains are disrupted, missed activities are not refunded',
      `The quote says “${source}” and some days depend on ${[...kinds].join(', ')}. It does not say what happens to a day that cannot run because of a disruption.`,
      'If a train, ferry or ropeway is cancelled and I miss an activity, is it refunded, rebooked or lost?',
    ),
  ];
}

// ── All edge rules ────────────────────────────────────────────────────────────

export const EDGE_RULES: ReadonlyArray<{ id: string; run: (r: Shape) => Ghost[] }> = [
  { id: 'R1.1', run: ruleMealsBeyondBreakfast },
  { id: 'R1.2', run: ruleAttractionTickets },
  { id: 'R1.3', run: ruleLuggageOnBulletTrain },
  { id: 'R1.4', run: ruleBacktracking },
  { id: 'R1.5', run: ruleAccommodationTax },
  { id: 'R1.6', run: ruleTravelInsurance },
  { id: 'R1.7', run: ruleVisaProcess },
  { id: 'R1.8', run: ruleCashAndCard },
  { id: 'R1.9', run: rulePeakDates },
  { id: 'R1.10', run: ruleShoppingStops },
  { id: 'R1.11', run: ruleDisruptionRefund },
];

/** Run every edge rule. Ghosts are unique by category and wording. */
export function applyEdgeRules(r: Shape): Ghost[] {
  const out: Ghost[] = [];
  const seen = new Set<string>();
  for (const rule of EDGE_RULES) {
    for (const g of rule.run(r)) {
      const key = `${g.category}|${g.sourceText.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(g);
    }
  }
  return out;
}

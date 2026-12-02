/**
 * merge.ts – folds ghosts that ask the same question into one ghost with several sources.
 *
 * "2 Adults", "1 Double Bed" and "Total No. of adults (2)" all say the price is for two
 * sharing: one question to the agency, so one ghost with three places in the quote.
 *
 * Pure and deterministic. Two ghosts merge only when they have the same category AND the
 * same topic:
 *   - the price component they refer to (land, tickets, airfare, visa, gst, ...), or
 *   - the edge-case rule that raised them (R1.2 across several days), or
 *   - for ghosts with neither, the category's single generic question
 *     ("which hotel will I stay in", "what do I get back if I cancel", ...).
 * Contradictions never merge unless their wording is identical: two statements that
 * disagree with each other are two different questions.
 *
 * Guarantees (property-tested): idempotent, never loses a source, never merges across
 * categories, never reorders: the merged ghost takes the place of its first member.
 */
import type { GhostCategory } from './types.js';
import type { GhostSource, UiGhost } from './session.js';

const normText = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const short = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** The sources of a ghost. Falls back to its sourceText for a ghost built without a list. */
export function sourcesOf(g: Pick<UiGhost, 'sources' | 'sourceText' | 'pageHint'>): GhostSource[] {
  return g.sources && g.sources.length > 0 ? g.sources : [{ text: g.sourceText, pageHint: g.pageHint }];
}

/** Ghosts with the same key ask the same question. The key always starts with the category. */
export function mergeKey(g: UiGhost): string {
  if (g.category === 'contradiction') return `contradiction|t:${normText(sourcesOf(g)[0]!.text)}`;
  if (g.componentKey !== null) return `${g.category}|c:${g.componentKey}`;
  // R1.9 (peak dates) is attached to the first price-change ghost, so it must not split that group.
  if (g.rule !== undefined && g.rule !== 'R1.9') return `${g.category}|r:${g.rule}`;
  return `${g.category}|*`;
}

const list = (texts: string[]): string => {
  const shown = texts.slice(0, 5).map((t) => `"${short(t.replace(/\s+/g, ' '), 50)}"`);
  const more = texts.length - shown.length;
  return shown.join('; ') + (more > 0 ? ` and ${more} more` : '');
};

/** One question for a merged group. Only called when the members' questions differ. */
function mergedQuestion(category: GhostCategory, rule: string | undefined, texts: string[], first: string): string {
  if (rule === 'R1.2') {
    return `Are entry tickets for ${texts.join('; ')} included in the price? If not, which ones are extra?`;
  }
  switch (category) {
    case 'vague-substitute':
      return 'Which hotels will I actually stay in, and how is each one guaranteed to match the hotel named in the quote?';
    case 'refund-risk':
      return 'What would I get back if I cancelled at each stage, taking all of the refund terms in the quote together?';
    case 'conditional-charge':
      return `Will any of these charges apply to my itinerary, and how much for each: ${list(texts)}?`;
    case 'excluded':
      return `Will any of these add to my cost, and how much for each: ${list(texts)}?`;
    default:
      return first;
  }
}

function combine(group: UiGhost[]): UiGhost {
  const first = group[0]!;
  if (group.length === 1) return first.sources ? first : { ...first, sources: sourcesOf(first) };

  const seen = new Set<string>();
  const sources: GhostSource[] = [];
  for (const g of group) {
    for (const s of sourcesOf(g)) {
      const k = normText(s.text);
      if (seen.has(k)) continue;
      seen.add(k);
      sources.push(s);
    }
  }
  const rule = group.find((g) => g.rule !== undefined)?.rule;
  const sameQuestion = group.every((g) => g.question === first.question);
  const sameReason = group.every((g) => g.reason === first.reason);
  const texts = sources.map((s) => s.text);
  return {
    ...first,
    sourceText: sources[0]!.text,
    sources,
    status: group.some((g) => g.status === 'open') ? 'open' : first.status,
    unclear: group.some((g) => g.unclear),
    note: group.find((g) => g.note !== null)?.note ?? null,
    question: sameQuestion ? first.question : mergedQuestion(first.category, rule, texts, first.question),
    reason:
      rule === 'R1.2' && !sameReason
        ? 'The quote names these attractions and does not say that tickets or entry are included.'
        : first.reason,
    ...(rule !== undefined ? { rule } : {}),
  };
}

/** Merge ghosts that ask the same question. The result keeps the order of first appearance. */
export function mergeGhosts(ghosts: readonly UiGhost[]): UiGhost[] {
  const groups = new Map<string, UiGhost[]>();
  for (const g of ghosts) {
    const k = mergeKey(g);
    const list = groups.get(k);
    if (list) list.push(g);
    else groups.set(k, [g]);
  }
  return [...groups.values()].map(combine);
}

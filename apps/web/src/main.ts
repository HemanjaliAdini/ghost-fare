import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/fraunces/full-italic.css';
import '@fontsource-variable/newsreader/wght.css';
import '@fontsource-variable/newsreader/wght-italic.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles.css';
import { formatINR } from '@ghost-fare/engine';
import type { ComponentKey } from '@ghost-fare/engine';
import quoteA from '@fixtures/quote-a.json';
import quoteB from '@fixtures/quote-b.json';
import { whatsappUrl } from './lib/whatsapp.js';
import quoteC from '@fixtures/quote-c.json';
import {
  newSession,
  answerGhost,
  answerComponent,
  computeTotal,
  openGhosts,
  buildAskMessage,
  parseRupees,
  componentLabel,
  type Extraction,
  type Session,
  type Answer,
  type UiGhost,
} from './lib/model.js';
import { findPlacement, unplacedByPage, glyphSide, type PageWords, type Placement } from './lib/match.js';
import { loadPages, sliceCanvases, postExtract, ocrPages } from './lib/upload.js';
import { h, fill, add, ghostIcon, ghostArt, deskIcon, candleRow } from './lib/dom.js';
import type { Child } from './lib/dom.js';
import { parseRoute, routeHash, type Route } from './lib/route.js';
import { buildSeance, type QuoteIn, type TimelineEntry, type Seance } from './lib/seance.js';
import { GROUPS, groupOf, toneOf, isClaimGhost, claimSentence, summonOrder } from './lib/haunt.js';
import { reducedMotion, countUp, pulse } from './lib/motion.js';

// ── State ─────────────────────────────────────────────────────────────────────

interface PageInfo {
  url: string;
  width: number;
  height: number;
}

interface Scan {
  title: string;
  extraction: Extraction;
  session: Session;
  pages: PageInfo[];
  /** null while OCR is still running */
  words: PageWords[] | null;
  placements: Map<string, Placement | null>;
  selected: string | null;
  notice: string | null;
  /** Ghosts that have been summoned so far (drives the staggered reveal and the counter). */
  summoned: Set<string>;
  /** Ledger lines whose amount has already counted up. */
  counted: Set<ComponentKey>;
  /** The true total has been revealed (candle moment played). */
  revealed: boolean;
  /** "Enter answers yourself" is open. */
  manualOpen: boolean;
}

let scan: Scan | null = null;
const app = document.getElementById('app') as HTMLElement;
const live = document.getElementById('live') as HTMLElement;

const announce = (msg: string): void => {
  live.textContent = '';
  window.setTimeout(() => (live.textContent = msg), 30);
};

const base = import.meta.env.BASE_URL;
const SAMPLES = {
  a: { title: 'Quote A', dir: `${base}samples/quote-a`, data: quoteA as unknown as Extraction },
  b: { title: 'Quote B', dir: `${base}samples/quote-b`, data: quoteB as unknown as Extraction },
  c: { title: 'Quote C', dir: `${base}samples/quote-c`, data: quoteC as unknown as Extraction },
};

// ── Landing ───────────────────────────────────────────────────────────────────

function renderLanding(message?: string): void {
  scan = null;
  document.body.classList.remove('has-sheet');
  const status = h('p', { class: 'status', role: 'status', id: 'upload-status' });
  const fileInput = h('input', {
    type: 'file',
    id: 'file',
    accept: 'application/pdf,image/*',
    onchange: (e: Event) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) void handleUpload(f, status);
    },
  });
  const strip = h('figure', { class: 'strip', hidden: true });
  void paintStrip(strip);
  fill(app,
    h(
      'section',
      { class: 'landing' },
      h('div', { class: 'lantern', 'aria-hidden': 'true' }),
      h(
        'div',
        { class: 'hero' },
        h(
          'div',
          { class: 'hero-copy' },
          h('p', { class: 'eyebrow' }, ghostIcon(), h('span', { class: 'eb-name' }, 'Ghost Fare'), h('span', { class: 'eb-dot', 'aria-hidden': 'true' }, '·'), h('span', { class: 'eb-sub' }, 'a quote auditor')),
          h('h1', {}, 'Find out what your travel quote will ', h('em', { class: 'really' }, 'really'), ' cost before you pay.'),
          h(
            'p',
            { class: 'lede' },
            'Ghosts appear on the exact wording that hides a cost. Answer them with the agency’s replies and the true total appears.',
          ),
        ),
        h('div', { class: 'hero-ghost' }, ghostArt()),
      ),
      message ? h('p', { class: 'notice', role: 'status' }, message) : null,
      strip,
      h(
        'div',
        { class: 'cta-row' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => go({ view: 'scan', which: 'a' }) }, 'Try a real quote: Quote A'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => go({ view: 'scan', which: 'b' }) }, 'Try a real quote: Quote B'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => go({ view: 'scan', which: 'c' }) }, 'Try a real quote: Quote C (8 nights)'),
        h('button', { class: 'btn seance-cta', type: 'button', onclick: () => go({ view: 'seance' }) }, 'Hold a séance: compare Quote A and Quote B'),
      ),
      h('p', { class: 'fine' }, 'Samples are anonymised and load saved results. They make no API calls.'),
      h(
        'ul',
        { class: 'how' },
        ...[
          ['Ghost Scan', 'Open a quote and ghosts rise from the exact wording that hides a cost.'],
          ['Quote Séance', 'Compare two versions and see what vanished when the price dropped.'],
          ['Ask & Banish', 'Send one question. Enter the reply and each ghost is banished, until the true total appears.'],
        ].map(([t, d], i) =>
          h('li', { class: 'index-card' }, h('h2', {}, deskIcon((['magnifier', 'candle', 'quill'] as const)[i] ?? 'quill'), t), h('p', {}, d)),
        ),
      ),
      h(
        'div',
        { class: 'upload card' },
        h('label', { for: 'file' }, 'Or upload your own quote (PDF or image)'),
        fileInput,
        h(
          'p',
          { class: 'fine' },
          'Uploads are read by a vision model, which only copies out the text and amounts. All sums are done by Ghost Fare’s own pricing engine.',
        ),
        status,
      ),
    ),
  );
}

/**
 * A cropped strip of the redacted Quote A sample around the "No hidden costs"
 * wording, with its ghost rising off it. Purely decorative: it carries a text
 * caption, and any failure just leaves the strip hidden.
 */
async function paintStrip(host: HTMLElement): Promise<void> {
  try {
    const res = await fetch(`${SAMPLES.a.dir}/words.json`);
    const words = (await res.json()) as PageWords[];
    const session = newSession(SAMPLES.a.data);
    const claim = session.ghosts.find(isClaimGhost);
    const pl = claim ? findPlacement(claim.sourceText, words, claim.pageHint) : null;
    const pw = pl ? words.find((w) => w.page === pl.page) : undefined;
    if (!claim || !pl || !pw) return;
    const top = Math.min(...pl.rects.map((r) => r.y0));
    const bottom = Math.max(...pl.rects.map((r) => r.y1));
    const y0 = Math.max(0, top - 150);
    const y1 = Math.min(pw.height, bottom + 70);
    const sh = y1 - y0;
    const crop = h('div', { class: 'crop', style: `aspect-ratio:${pw.width} / ${sh}` });
    const marks = pl.rects.map((r, i) =>
      h(
        'span',
        {
          class: `mark tone-teal claim strip-mark${i === 0 ? ` first glyph-${glyphSide(r, pw.words, pw.width)}` : ''}`,
          style: `left:${(r.x0 / pw.width) * 100}%;top:${((r.y0 - y0) / sh) * 100}%;width:${((r.x1 - r.x0) / pw.width) * 100}%;height:${((r.y1 - r.y0) / sh) * 100}%`,
        },
        i === 0 ? h('span', { class: 'glyph' }, ghostIcon(22)) : null,
        i === 0 ? h('span', { class: 'chip' }, ghostIcon(), h('span', { class: 'lbl' }, claimSentence(session.ghosts.length - 1))) : null,
      ),
    );
    add(
      crop,
      h('img', {
        src: `${SAMPLES.a.dir}/page-${pl.page}.png`,
        alt: 'A cropped strip of a Chennai travel agency quote reading: Transparent Pricing, No hidden costs.',
        style: `top:${-(y0 / sh) * 100}%`,
      }),
      ...marks,
    );
    add(
      host,
      crop,
      h('figcaption', { class: 'fine' }, 'Quote A, anonymised sample. The wording is real; the ghost shows what the fine print says.'),
    );
    host.hidden = false;
  } catch {
    host.hidden = true;
  }
}

async function openSample(which: 'a' | 'b' | 'c', notice: string | null = null): Promise<void> {
  const s = SAMPLES[which];
  const pages: PageInfo[] = [];
  let words: PageWords[] = [];
  try {
    const res = await fetch(`${s.dir}/words.json`);
    words = (await res.json()) as PageWords[];
  } catch {
    words = [];
  }
  const pageCount = words.length > 0 ? words.length : 7;
  for (let i = 0; i < pageCount; i++) {
    const w = words.find((p) => p.page === i);
    pages.push({ url: `${s.dir}/page-${i}.png`, width: w?.width ?? 825, height: w?.height ?? 2292 });
  }
  startScan(s.title, s.data, pages, words, notice);
}

// ── Upload ────────────────────────────────────────────────────────────────────

async function handleUpload(file: File, status: HTMLElement): Promise<void> {
  const say = (m: string): void => {
    status.textContent = m;
  };
  try {
    say('Preparing your file…');
    const loaded = await loadPages(file, say);
    const { slices, pageOfSlice } = sliceCanvases(loaded);
    say(`Reading ${slices.length} slice${slices.length === 1 ? '' : 's'}… this can take up to a minute.`);
    const out = await postExtract(slices, pageOfSlice, say);
    if (!out.ok) {
      await openSample(
        'a',
        `${out.reason} Showing Quote A as a sample instead, so you can still see how Ghost Fare works.`,
      );
      return;
    }
    const pages = loaded.canvases.map((c, i) => ({ url: loaded.urls[i] ?? '', width: c.width, height: c.height }));
    startScan(file.name, out.result, pages, null, loaded.notice);
    ocrPages(loaded.canvases, (m) => announce(m))
      .then((w) => setWords(w))
      .catch(() => setWords([]));
  } catch (err) {
    say(err instanceof Error ? err.message : 'Something went wrong reading that file.');
  }
}

// ── Scan view ─────────────────────────────────────────────────────────────────

function startScan(title: string, extraction: Extraction, pages: PageInfo[], words: PageWords[] | null, notice: string | null): void {
  scan = {
    title,
    extraction,
    session: newSession(extraction),
    pages,
    words,
    placements: new Map(),
    selected: null,
    notice,
    summoned: new Set(),
    counted: new Set(),
    revealed: false,
    manualOpen: false,
  };
  computePlacements();
  renderScan();
  window.scrollTo({ top: 0 });
  summon();
}

/** Label shown on a ghost. The marketing claim speaks for itself. */
function ghostLabel(g: UiGhost): string {
  return scan && isClaimGhost(g) ? claimSentence(scan.session.ghosts.length - 1) : g.label;
}

/**
 * Summon ghosts one by one (about 120 ms apart), the marketing claim first.
 * The header counter ticks up as each one appears. Reduced motion: all at once.
 */
function summon(): void {
  const sc = scan;
  if (!sc) return;
  const position = (g: UiGhost): number | null => {
    const pl = sc.placements.get(g.id);
    if (pl) return pl.page * 100000 + (pl.rects[0]?.y0 ?? 0);
    return null;
  };
  const order = summonOrder(sc.session.ghosts, position);
  const reveal = (id: string): void => {
    if (scan !== sc) return;
    sc.summoned.add(id);
    document.querySelectorAll<HTMLElement>(`[data-ghost="${CSS.escape(id)}"]`).forEach((el) => {
      el.classList.remove('pre');
      pulse(el, 'rising', 1000);
    });
    renderBar();
  };
  if (reducedMotion()) {
    order.forEach((g) => reveal(g.id));
    return;
  }
  order.forEach((g, i) => window.setTimeout(() => reveal(g.id), 250 + i * 120));
}

function computePlacements(): void {
  if (!scan) return;
  scan.placements = new Map();
  if (!scan.words) return;
  for (const g of scan.session.ghosts) {
    scan.placements.set(g.id, findPlacement(g.sourceText, scan.words, g.pageHint));
  }
}

function setWords(w: PageWords[]): void {
  if (!scan) return;
  scan.words = w;
  computePlacements();
  renderPages();
  refreshGhostStates();
  announce('Ghosts are now placed on the wording.');
}

function renderScan(): void {
  if (!scan) return;
  const sc = scan;
  fill(app,
    h(
      'div',
      { class: 'bar' },
      h('button', { class: 'btn ghosty', type: 'button', onclick: goHome }, '← Back'),
      h('p', { class: 'badge', id: 'badge' }),
      h('p', { class: 'bar-total', id: 'bar-total' }),
      h(
        'a',
        { class: 'btn small', href: '#total-panel', onclick: jump('total-panel') },
        'Total',
      ),
      h(
        'a',
        { class: 'btn small', href: '#index-panel', onclick: jump('index-panel') },
        'Ghosts',
      ),
      h(
        'a',
        { class: 'btn small', href: '#ask-panel', onclick: jump('ask-panel') },
        'Ask',
      ),
    ),
    sc.notice ? h('p', { class: 'notice banner', role: 'status' }, sc.notice) : null,
    h(
      'div',
      { class: 'layout' },
      h(
        'section',
        { class: 'pages', 'aria-label': `${sc.title}: quote pages with ghosts` },
        h('h2', { class: 'sr-only' }, 'Quote pages'),
        h('div', { id: 'pages' }),
      ),
      h(
        'div',
        { class: 'side' },
        h('section', { id: 'total-panel', class: 'card ledger', 'aria-labelledby': 'total-h', tabindex: '-1' }),
        h('section', { id: 'index-panel', class: 'card', 'aria-labelledby': 'index-h', tabindex: '-1' }),
        h('section', { id: 'ask-panel', class: 'card', 'aria-labelledby': 'ask-h', tabindex: '-1' }),
      ),
    ),
    h('section', { id: 'ghost-panel', class: 'sheet card', 'aria-labelledby': 'ghost-h', tabindex: '-1', hidden: true }),
  );
  renderPages();
  renderAll();
}

const jump = (id: string) => (e: Event) => {
  e.preventDefault();
  const el = document.getElementById(id);
  el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  el?.focus({ preventScroll: true });
};

function renderPages(): void {
  if (!scan) return;
  const sc = scan;
  const host = document.getElementById('pages') as HTMLElement;
  host.replaceChildren();
  const unplaced = unplacedByPage(sc.session.ghosts, sc.placements, sc.pages.length);
  sc.pages.forEach((p, i) => {
    const wrap = h('div', { class: 'page', style: `aspect-ratio:${p.width}/${p.height}` });
    wrap.append(
      h('img', {
        src: p.url,
        alt: `Quote page ${i + 1} of ${sc.pages.length}`,
        width: String(p.width),
        height: String(p.height),
        loading: i === 0 ? 'eager' : 'lazy',
      }),
    );
    const pins = h('ul', { class: 'pins' });
    const pinIds = new Set(unplaced.get(i) ?? []);
    const pageWords = sc.words?.find((w) => w.page === i)?.words ?? [];
    sc.session.ghosts.forEach((g, gi) => {
      const pl = sc.placements.get(g.id) ?? null;
      const placed = pl && pl.page === i;
      if (placed && pl) {
        const label = ghostLabel(g);
        const claim = isClaimGhost(g);
        const pre = sc.summoned.has(g.id) ? '' : ' pre';
        pl.rects.forEach((r, ri) => {
          const first = ri === 0;
          const right = (r.x0 + r.x1) / 2 / p.width > 0.55 ? ' anchor-right' : '';
          const side = first ? ` glyph-${glyphSide(r, pageWords, p.width)}` : '';
          const el = h(
            first ? 'button' : 'span',
            {
              class: `mark tone-${toneOf(g.category)}${claim ? ' claim' : ''}${first ? ' first' : ''}${right}${side}${pre}`,
              'data-ghost': g.id,
              style: `left:${(r.x0 / p.width) * 100}%;top:${(r.y0 / p.height) * 100}%;width:${((r.x1 - r.x0) / p.width) * 100}%;height:${((r.y1 - r.y0) / p.height) * 100}%;--d:${(gi % 8) * 400}ms`,
              ...(first
                ? {
                    type: 'button',
                    'aria-label': markerAria(g, label),
                    onclick: (e: Event) => select(g.id, e.currentTarget as HTMLElement),
                  }
                : { 'aria-hidden': 'true' }),
            },
            first ? h('span', { class: 'glyph' }, ghostIcon(20)) : null,
            first
              ? h('span', { class: 'chip' }, ghostIcon(), h('span', { class: 'lbl' }, label), h('span', { class: 'ban' }, '✓ Banished'))
              : null,
          );
          wrap.append(el);
        });
      } else if (pinIds.has(g.id)) {
        pins.append(
          h(
            'li',
            {},
            h(
              'button',
              {
                type: 'button',
                class: `pin tone-${toneOf(g.category)}${sc.summoned.has(g.id) ? '' : ' pre'}`,
                'data-ghost': g.id,
                onclick: (e: Event) => select(g.id, e.currentTarget as HTMLElement),
              },
              ghostIcon(),
              h('span', {}, `${ghostLabel(g)}: "${g.sourceText.length > 40 ? g.sourceText.slice(0, 40) + '…' : g.sourceText}"`),
              h('small', {}, sc.words === null ? ' (finding the wording…)' : ' (exact wording not found on this page)'),
            ),
          ),
        );
      }
    });
    add(host,
      pins.childElementCount > 0
        ? h('div', { class: 'pins-wrap' }, h('p', { class: 'pins-note' }, `Ghosts pinned to page ${i + 1}:`), pins)
        : null,
      wrap,
    );
  });
  refreshGhostStates();
}

const markerAria = (g: UiGhost, label: string): string =>
  `${g.status === 'open' ? 'Ghost' : 'Banished ghost'}: ${label}. "${g.sourceText.slice(0, 80)}". Open details.`;

function refreshGhostStates(): void {
  if (!scan) return;
  const byId = new Map(scan.session.ghosts.map((g) => [g.id, g]));
  document.querySelectorAll<HTMLElement>('[data-ghost]').forEach((el) => {
    const g = byId.get(el.dataset.ghost ?? '');
    if (!g) return;
    el.classList.toggle('is-answered', g.status !== 'open');
    el.classList.toggle('is-selected', scan?.selected === g.id);
    if (el.matches('button.mark')) el.setAttribute('aria-label', markerAria(g, ghostLabel(g)));
  });
}

/** Scroll the ghost's marker into view and give it a brief ping. */
function focusMarker(id: string): void {
  const el = document.querySelector<HTMLElement>(`.mark.first[data-ghost="${CSS.escape(id)}"], .pin[data-ghost="${CSS.escape(id)}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  pulse(el, 'ping', 1600);
}

// ── Selection and ghost panel ─────────────────────────────────────────────────

let opener: HTMLElement | null = null;

function select(id: string, from: HTMLElement | null): void {
  if (!scan) return;
  scan.selected = id;
  opener = from;
  renderGhostPanel(true);
  refreshGhostStates();
}

function closePanel(): void {
  if (!scan) return;
  scan.selected = null;
  renderGhostPanel(false);
  refreshGhostStates();
  opener?.focus();
}

function renderGhostPanel(focus: boolean): void {
  if (!scan) return;
  const panel = document.getElementById('ghost-panel') as HTMLElement;
  const g = scan.session.ghosts.find((x) => x.id === scan?.selected);
  if (!g) {
    panel.hidden = true;
    panel.replaceChildren();
    document.body.classList.remove('has-sheet');
    return;
  }
  const pl = scan.placements.get(g.id) ?? null;
  const err = h('p', { class: 'error', role: 'alert' });
  const input = h('input', {
    id: 'ans',
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    placeholder: 'e.g. 1,45,000',
    'aria-describedby': 'ans-help',
  }) as HTMLInputElement;
  const apply = (a: Answer): void => {
    if (!scan) return;
    scan.session = answerGhost(scan.session, g.id, a);
    const now = scan.session.ghosts.find((x) => x.id === g.id);
    renderAll();
    renderGhostPanel(true);
    refreshGhostStates();
    const t = computeTotal(scan.session);
    announce(
      `${a.kind === 'unclear' ? 'Marked as still unclear' : a.kind === 'reset' ? 'Answer cleared' : 'Answer saved'}. Ghost is now ${now?.status ?? 'open'}. Total is ${t.status === 'complete' ? formatINR(t.totalPaise) : 'pending'}.`,
    );
  };
  const save = (): void => {
    const paise = parseRupees(input.value);
    if (paise === null) {
      err.textContent = 'Enter a whole rupee amount, for example 145000 or 1,45,000.';
      input.focus();
      return;
    }
    apply({ kind: 'amount', paise });
  };
  const statusText =
    g.status === 'open' ? (g.unclear ? 'Open: the agency’s answer was unclear' : 'Open') : g.status === 'answered' ? 'Answered' : 'Confirmed included';

  panel.hidden = false;
  document.body.classList.add('has-sheet');
  fill(panel, h('div', { class: 'sheet-body' },
    h(
      'div',
      { class: 'panel-head' },
      h('h2', { id: 'ghost-h', tabindex: '-1' }, ghostIcon(), ghostLabel(g)),
      h('button', { class: 'btn small', type: 'button', onclick: closePanel }, 'Close'),
    ),
    h('p', { class: `status-pill s-${g.status}` }, statusText),
    h('h3', {}, 'What the quote says'),
    h('blockquote', {}, g.sourceText),
    pl === null
      ? h(
          'p',
          { class: 'fine' },
          scan.words === null
            ? 'Still finding this wording on the page. The ghost is pinned to the slice for now.'
            : 'We could not find this exact wording on the page image, so the ghost is pinned beside the slice instead.',
        )
      : null,
    h('h3', {}, 'Why it matters'),
    h('p', {}, g.reason),
    h('h3', {}, 'Question for the agency'),
    h('p', { class: 'question' }, g.question),
    g.note ? h('p', { class: 'note' }, g.note) : null,
    h('h3', {}, 'The agency’s answer'),
    h(
      'form',
      {
        class: 'answer',
        onsubmit: (e: Event) => {
          e.preventDefault();
          save();
        },
      },
      h('label', { for: 'ans' }, g.componentKey === 'land' ? 'Solo price in ₹' : 'Amount in ₹'),
      h(
        'p',
        { id: 'ans-help', class: 'fine' },
        g.componentKey
          ? 'Leave it empty if the agency has not said. Empty means unknown, not zero.'
          : 'Optional. Record an amount, or say it is included.',
      ),
      input,
      err,
      h(
        'div',
        { class: 'btn-row' },
        h('button', { class: 'btn primary', type: 'submit' }, 'Save amount'),
        h('button', { class: 'btn', type: 'button', onclick: () => apply({ kind: 'included' }) }, 'It is included'),
        h('button', { class: 'btn', type: 'button', onclick: () => apply({ kind: 'unclear' }) }, 'Still unclear'),
        g.status !== 'open' ? h('button', { class: 'btn ghosty', type: 'button', onclick: () => apply({ kind: 'reset' }) }, 'Clear answer') : null,
      ),
    ),
  ));
  panel.onkeydown = (e) => {
    if (e.key === 'Escape') closePanel();
  };
  if (focus) (document.getElementById('ghost-h') as HTMLElement).focus();
}

// ── Side panels ───────────────────────────────────────────────────────────────

function renderAll(): void {
  renderBar();
  renderTotal();
  renderIndex();
  renderAsk();
}

let shownCount = -1;

function renderBar(): void {
  if (!scan) return;
  const sc = scan;
  // The counter only counts ghosts that have been summoned, so it ticks up with the reveal.
  const open = openGhosts(sc.session).filter((g) => sc.summoned.has(g.id)).length;
  const total = computeTotal(sc.session);
  const badge = document.getElementById('badge') as HTMLElement;
  if (sc.summoned.size === 0) badge.textContent = 'Summoning ghosts…';
  else if (open === 0 && sc.summoned.size === sc.session.ghosts.length) badge.textContent = 'No open ghosts';
  else fill(badge, h('span', { class: 'num' }, String(open)), ` ghost${open === 1 ? '' : 's'} haunting this quote`);
  if (open !== shownCount) pulse(badge, 'tick', 300);
  shownCount = open;
  (document.getElementById('bar-total') as HTMLElement).textContent =
    total.status === 'complete' ? `Total ${formatINR(total.totalPaise)}` : 'Total pending';
}

/** Open the ghost behind a component, or the manual entry if no ghost covers it. */
function openComponent(key: ComponentKey, from: HTMLElement): void {
  if (!scan) return;
  const g =
    scan.session.ghosts.find((x) => x.componentKey === key && x.status === 'open') ??
    scan.session.ghosts.find((x) => x.componentKey === key);
  if (g) {
    focusMarker(g.id);
    select(g.id, from);
    return;
  }
  scan.manualOpen = true;
  renderTotal();
  (document.getElementById(`manual-${key}`) as HTMLElement | null)?.focus();
}

function manualRows(sc: Scan): HTMLElement[] {
  return sc.session.components.map((c) => {
    const key: ComponentKey = c.key;
    const input = h('input', {
      id: `manual-${key}`,
      type: 'text',
      inputmode: 'decimal',
      autocomplete: 'off',
      'aria-label': `${componentLabel(key)}: amount in rupees`,
      placeholder: '₹ amount',
    }) as HTMLInputElement;
    const err = h('span', { class: 'error', role: 'alert' });
    const commit = (a: Answer): void => {
      sc.session = answerComponent(sc.session, key, a);
      renderAll();
      if (sc.selected) renderGhostPanel(false);
      refreshGhostStates();
      announce('Saved.');
    };
    const value =
      c.state.kind === 'amount' ? formatINR(c.state.paise) : c.state.kind === 'included' ? 'Included' : 'Unknown';
    return h(
      'li',
      { class: `row s-${c.state.kind}` },
      h('span', { class: 'row-label' }, c.label),
      h('strong', { class: 'money' }, value),
      c.state.kind === 'unknown'
        ? h(
            'form',
            {
              class: 'mini',
              onsubmit: (e: Event) => {
                e.preventDefault();
                const paise = parseRupees(input.value);
                if (paise === null) {
                  err.textContent = 'Enter a whole rupee amount.';
                  return;
                }
                commit({ kind: 'amount', paise });
              },
            },
            input,
            h('button', { class: 'btn small', type: 'submit' }, 'Save'),
            h('button', { class: 'btn small', type: 'button', onclick: () => commit({ kind: 'included' }) }, 'Included'),
            err,
          )
        : h('button', { class: 'btn small ghosty', type: 'button', onclick: () => commit({ kind: 'reset' }) }, 'Change'),
    );
  });
}

function renderTotal(): void {
  if (!scan) return;
  const sc = scan;
  const panel = document.getElementById('total-panel') as HTMLElement;
  const total = computeTotal(sc.session);
  const counts: Array<[HTMLElement, number]> = [];

  // One ledger line per component. Unknown stays unknown; it is never shown as zero.
  const lines = sc.session.components.map((c) => {
    let value: HTMLElement;
    if (c.state.kind === 'amount') {
      const paise = c.state.paise;
      const amt = h('span', { class: 'amt', 'aria-hidden': 'true' }, formatINR(paise));
      if (!sc.counted.has(c.key)) counts.push([amt, paise]);
      sc.counted.add(c.key);
      value = h('span', { class: 'val' }, amt, h('span', { class: 'sr-only' }, formatINR(paise)));
    } else {
      sc.counted.delete(c.key);
      value = h('span', { class: `val ${c.state.kind === 'included' ? 'inc' : 'unk'}` }, c.state.kind === 'included' ? 'Included' : 'Not priced yet');
    }
    return h('li', { class: `line s-${c.state.kind}` }, h('span', { class: 'lbl' }, c.label), value);
  });

  // Shown exactly as extracted: the currency symbol comes from the data, never assumed.
  const headline = sc.extraction.header.headline.trim() || 'not stated';
  const unknownKeys = total.status === 'pending' ? total.unknownKeys : [];
  const x = unknownKeys.length;

  const totalBlock =
    total.status === 'complete'
      ? h(
          'div',
          { class: `true-total revealed${sc.revealed ? '' : ' candle'}` },
          h('span', { class: 'stamp', 'aria-hidden': 'true' }, 'True total'),
          h('p', { class: 'tt-label' }, 'Your true solo total'),
          h('p', { class: 'tt-amount' }, formatINR(total.totalPaise)),
          h('p', { class: 'fine' }, 'Every part has a confirmed amount or is confirmed as included.'),
        )
      : h(
          'div',
          { class: 'true-total' },
          h('p', { class: 'tt-label' }, 'Your true solo total: ', h('strong', { class: 'tt-pending' }, 'Pending.')),
          h('p', { class: 'fine' }, `${x} ghost${x === 1 ? ' stands' : 's stand'} between you and it. An unknown cost is never counted as zero.`),
          h(
            'ul',
            { class: 'chips' },
            ...unknownKeys.map((k) =>
              h(
                'li',
                {},
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'cchip',
                    onclick: (e: Event) => openComponent(k, e.currentTarget as HTMLElement),
                  },
                  ghostIcon(),
                  componentLabel(k).replace(/ \(.*\)/, ''),
                ),
              ),
            ),
          ),
        );
  if (total.status === 'complete' && !sc.revealed) {
    sc.revealed = true;
    announce(`Every ghost is answered. Your true solo total is ${formatINR(total.totalPaise)}.`);
  } else if (total.status !== 'complete') {
    sc.revealed = false;
  }

  const quoted = sc.extraction.pricedLines.map((p) => h('li', {}, `${p.label.replace(/\s*:\s*$/, '')}: ${p.amountAsWritten}`));
  const tcsNote =
    total.status === 'complete' && total.tcs !== null && total.tcs > 0
      ? h('p', { class: 'tcs' }, `Includes TCS of ${formatINR(total.tcs)}. This is recoverable when you file your income tax return.`)
      : h('p', { class: 'tcs' }, 'TCS is shown on its own line. It is recoverable when you file your income tax return.');

  const manual = h(
    'details',
    { class: 'manual', id: 'manual', ontoggle: (e: Event) => (sc.manualOpen = (e.currentTarget as HTMLDetailsElement).open) },
    h('summary', {}, 'Enter answers yourself'),
    h('p', { class: 'fine' }, 'Leave a field empty if the agency has not said. Empty means unknown, not zero.'),
    h('ul', { class: 'rows' }, ...manualRows(sc)),
  ) as HTMLDetailsElement;
  if (sc.manualOpen) manual.setAttribute('open', '');

  fill(
    panel,
    h('h2', { id: 'total-h' }, 'True total ledger'),
    h(
      'p',
      { class: 'headline-line' },
      h('span', { class: 'lbl' }, `Quote headline, per person, ${sc.session.sharedFor} sharing (for reference)`),
      h('span', { class: 'val' }, headline),
    ),
    h('ul', { class: 'ledger-lines' }, ...lines),
    totalBlock,
    tcsNote,
    manual,
    h(
      'details',
      {},
      h('summary', {}, `What the quote says (priced for ${sc.session.sharedFor} sharing, not your price)`),
      h('ul', { class: 'quoted' }, ...quoted),
    ),
  );
  for (const [el, paise] of counts) countUp(el, paise);
}

// ── Ghost index ───────────────────────────────────────────────────────────────

function renderIndex(): void {
  if (!scan) return;
  const sc = scan;
  const panel = document.getElementById('index-panel') as HTMLElement;
  const groups = GROUPS.map((grp) => {
    const gs = sc.session.ghosts.filter((g) => groupOf(g.category) === grp.id);
    if (gs.length === 0) return null;
    const open = gs.filter((g) => g.status === 'open').length;
    return h(
      'div',
      { class: 'ix-group' },
      h('h3', { id: `ix-${grp.id}` }, `${grp.title} (${open} open)`),
      h(
        'ul',
        { class: 'ix-list', 'aria-labelledby': `ix-${grp.id}` },
        ...gs.map((g) => {
          const text = g.sourceText.length > 56 ? g.sourceText.slice(0, 56).trimEnd() + '…' : g.sourceText;
          return h(
            'li',
            {},
            h(
              'button',
              {
                type: 'button',
                class: `ix tone-${toneOf(g.category)}${g.status !== 'open' ? ' is-answered' : ''}${sc.summoned.has(g.id) ? '' : ' pre'}`,
                'data-ghost': g.id,
                onclick: (e: Event) => {
                  focusMarker(g.id);
                  select(g.id, e.currentTarget as HTMLElement);
                },
              },
              ghostIcon(),
              h(
                'span',
                { class: 'ix-text' },
                h('span', { class: 'ix-label' }, ghostLabel(g)),
                h('span', { class: 'ix-src' }, `“${text}”`),
              ),
              g.status !== 'open' ? h('span', { class: 'ix-ban' }, '✓ Banished') : null,
            ),
          );
        }),
      ),
    );
  });
  fill(panel, h('h2', { id: 'index-h' }, 'Ghost index'), h('div', { class: 'ix-scroll' }, ...groups));
}

/** Read-only message box with a copy button. */
function messageBox(msg: string, id: string): HTMLElement {
  const copied = h('span', { class: 'fine', role: 'status' });
  const area = h('textarea', { id, readonly: true, rows: '12' }) as HTMLTextAreaElement;
  area.value = msg;
  return h(
    'div',
    {},
    h('label', { for: id, class: 'sr-only' }, 'Message to the agency'),
    area,
    h(
      'div',
      { class: 'btn-row' },
      h(
        'button',
        {
          class: 'btn primary',
          type: 'button',
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(area.value);
            } catch {
              area.select();
              document.execCommand('copy');
            }
            copied.textContent = 'Copied.';
          },
        },
        'Copy message',
      ),
      h(
        'a',
        {
          class: 'btn whatsapp',
          href: whatsappUrl(msg),
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': 'Send on WhatsApp (opens in a new tab; you choose the contact)',
        },
        'Send on WhatsApp',
      ),
      copied,
    ),
  );
}

function renderAsk(): void {
  if (!scan) return;
  const panel = document.getElementById('ask-panel') as HTMLElement;
  const msg = buildAskMessage(scan.session, seanceAsks);
  fill(panel,
    h('h2', { id: 'ask-h' }, 'Ask the agency'),
    msg ? messageBox(msg, 'ask-text') : h('p', {}, 'Nothing left to ask. No open ghosts affect the price.'),
  );
}

// ── Séance ────────────────────────────────────────────────────────────────────

/** Questions added from the Séance. They join the Ask-the-agency message in every view. */
let seanceAsks: string[] = [];

const MARK_LABEL = {
  same: 'Unchanged',
  vanished: 'Vanished',
  moved: 'Moved',
  changed: 'Changed',
  added: 'New',
} as const;

function entryView(e: TimelineEntry, side: 'a' | 'b'): HTMLElement {
  const route =
    e.mark === 'moved' && e.fromDay !== undefined && e.toDay !== undefined
      ? h('span', { class: 'route' }, `Day ${e.fromDay} → Day ${e.toDay}`)
      : null;
  const body: Child[] =
    e.mark === 'changed' && side === 'b' && e.otherText
      ? [h('span', { class: 'was' }, e.otherText), h('span', { class: 'arrow', 'aria-label': 'changed to' }, ' → '), h('span', {}, e.text)]
      : [h('span', {}, e.text)];
  return h(
    'li',
    { class: `item m-${e.mark}` },
    e.mark === 'same' ? h('span', { class: 'sr-only' }, 'Unchanged: ') : h('span', { class: `tag t-${e.mark}` }, MARK_LABEL[e.mark]),
    h('span', { class: 'txt' }, ...body),
    route,
  );
}

function column(label: string, day: number, entries: TimelineEntry[], side: 'a' | 'b'): HTMLElement {
  return h(
    'section',
    { class: `col col-${side}`, 'aria-label': `${label}, day ${day}` },
    h('h4', { class: 'colhead' }, label),
    entries.length > 0
      ? h('ul', { class: 'items' }, ...entries.map((e) => entryView(e, side)))
      : h('p', { class: 'empty' }, 'Nothing listed'),
  );
}

function renderSeance(): void {
  scan = null;
  document.body.classList.remove('has-sheet');
  const s: Seance = buildSeance(SAMPLES.a.data as unknown as QuoteIn, SAMPLES.b.data as unknown as QuoteIn);
  const sessionB = newSession(SAMPLES.b.data);

  const askHost = h('section', { id: 'ask-panel', class: 'card', 'aria-labelledby': 'ask-h', tabindex: '-1' });
  const status = h('p', { class: 'fine', role: 'status' });
  const paintAsk = (): void => {
    const msg = buildAskMessage(sessionB, seanceAsks);
    fill(askHost,
      h('h2', { id: 'ask-h' }, 'Ask the agency'),
      seanceAsks.length === 0
        ? h('p', {}, 'Use “Ask about this” above to draft a question about what vanished or moved.')
        : msg
          ? messageBox(msg, 'ask-text')
          : null,
    );
  };
  paintAsk();

  const askNow = (): void => {
    seanceAsks = [...s.questions];
    paintAsk();
    status.textContent = `Added ${seanceAsks.length} question${seanceAsks.length === 1 ? '' : 's'} to your message to the agency.`;
    announce(status.textContent);
    askHost.focus();
    askHost.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  };

  const note =
    s.differencePaise === null
      ? 'One of the quotes has no readable headline price, so no saving is shown.'
      : 'Both quotes are priced per person for two adults sharing. This is the gap between the two headline prices. It is not your solo price, which stays unknown until the agency confirms it.';

  fill(app,
    h(
      'div',
      { class: 'bar' },
      h('button', { class: 'btn ghosty', type: 'button', onclick: goHome }, '← Back'),
      h('p', { class: 'badge' }, 'Quote Séance'),
    ),
    h(
      'div',
      { class: 'seance' },
      candleRow(),
      h('p', { class: 'eyebrow' }, ghostIcon(), ' Quote A and Quote B'),
      h('h1', { id: 'seance-h', tabindex: '-1' }, s.summary.headline),
      h('p', { class: 'fine on-dark' }, note),
      h(
        'section',
        { class: 'card summary', 'aria-labelledby': 'sum-h' },
        h('h2', { id: 'sum-h' }, 'In short'),
        ...s.summary.sentences.map((t) => h('p', {}, t)),
        s.questions.length > 0
          ? h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'button', onclick: askNow }, 'Ask about this'), status)
          : null,
      ),
      h(
        'section',
        { class: 'timeline', 'aria-labelledby': 'tl-h' },
        h('h2', { id: 'tl-h' }, 'Day by day'),
        h(
          'p',
          { class: 'legend' },
          h('span', { class: 'tag t-vanished' }, 'Vanished'),
          ' in Quote A, gone from Quote B. ',
          h('span', { class: 'tag t-moved' }, 'Moved'),
          ' to another day. ',
          h('span', { class: 'tag t-changed' }, 'Changed'),
          ' wording. ',
          h('span', { class: 'tag t-added' }, 'New'),
          ' in Quote B. Dimmed lines are the same in both.',
        ),
        h(
          'ol',
          { class: 'days' },
          ...s.timeline.map((d) =>
            h(
              'li',
              { class: 'day' },
              h('h3', {}, `Day ${d.day}`),
              h('div', { class: 'cols' }, column('Quote A', d.day, d.a, 'a'), column('Quote B', d.day, d.b, 'b')),
            ),
          ),
        ),
      ),
      askHost,
    ),
  );
  window.scrollTo({ top: 0 });
  (document.getElementById('seance-h') as HTMLElement).focus({ preventScroll: true });
}

// ── Routing ───────────────────────────────────────────────────────────────────

function go(r: Route): void {
  const next = routeHash(r);
  if (location.hash === next || (next === '' && location.hash === '')) {
    void route();
  } else {
    location.hash = next;
  }
}

function goHome(): void {
  go({ view: 'landing' });
}

async function route(): Promise<void> {
  const r = parseRoute(location.hash);
  if (r.view === 'seance') renderSeance();
  else if (r.view === 'scan') await openSample(r.which);
  else renderLanding();
}

window.addEventListener('hashchange', () => void route());

// ── Lantern ───────────────────────────────────────────────────────────────────

/** A faint light that follows the cursor on the landing page. Fine pointers only, never with reduced motion. */
if (typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let frame = 0;
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse' || frame || reducedMotion()) return;
      const lantern = document.querySelector<HTMLElement>('.lantern');
      if (!lantern) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        lantern.style.transform = `translate3d(${e.clientX - 320}px, ${e.clientY - 320}px, 0)`;
        lantern.classList.add('on');
      });
    },
    { passive: true },
  );
}

// ── Boot ──────────────────────────────────────────────────────────────────────

void route();

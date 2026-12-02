import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/fraunces/full-italic.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/creepster/400.css';
import '@fontsource/special-elite/400.css';
import './styles.css';
import './landing.css';
import {
  formatINR,
  parseAmount,
  rankGhosts,
  matchedPreferences,
  budgetCheck,
  parseBudget,
  componentShortLabel,
  PREF_KEYS,
  PREF_LABEL,
} from '@ghost-fare/engine';
import type { ComponentKey, PrefKey, TripPreferences } from '@ghost-fare/engine';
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
  componentLabel,
  type Extraction,
  type Session,
  type Answer,
  type UiGhost,
} from './lib/model.js';
import { findPlacement, placeSources, firstPlacement, unplacedByPage, glyphSide, type PageWords, type Placement } from './lib/match.js';
import { loadPrefs, savePrefs, budgetSentence, tripSummary } from './lib/prefs.js';
import { loadPages, sliceCanvases, postExtract, ocrPages } from './lib/upload.js';
import { loadErrorMessage, looksLikeTravelQuote, checkSliceSizes, NOT_A_QUOTE_MESSAGE } from './lib/upload-messages.js';
import { h, fill, add, ghostIcon, wordmark, emptyGhost, speakerIcon } from './lib/dom.js';
import {
  EFFECT_MS,
  OnceGuard,
  riseSchedule,
  wispSpecs,
  materialiseTiming,
  totalPhase,
  driftDirection,
} from './lib/haunting.js';
import { buildLanding } from './lib/landing.js';
import type { Child } from './lib/dom.js';
import { parseRoute, routeHash, type Route } from './lib/route.js';
import { buildSeance, type QuoteIn, type TimelineEntry, type Seance } from './lib/seance.js';
import { GROUPS, groupOf, type GroupId, toneOf, isClaimGhost, claimSentence, summonOrder, badgeState, pendingNote, NO_GHOSTS_TEXT, WORLD_LINES } from './lib/haunt.js';
import { reducedMotion, osReducedMotion, setGentle, countUp, pulse } from './lib/motion.js';
import { loadSettings, saveSettings, resolveEffects, type Settings } from './lib/settings.js';
import { SWEEP_MS, pageSweep, sweepRiseDelay, focusCentre } from './lib/lantern.js';
import { createSound, browserAudio, captionFor, type SoundKind } from './lib/sound.js';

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
  /** First placement found for each ghost (used to scroll to it and to order the reveal). */
  placements: Map<string, Placement | null>;
  /** One placement per source of each ghost: a merged ghost has a marker on every source. */
  sourcePlacements: Map<string, Array<Placement | null>>;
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
  /** Which markers the stage shows. */
  filter: 'all' | 'open' | 'answered';
  /** Active tab of the right panel. */
  tab: 'total' | 'ghost' | 'message';
  /** Which pane is showing on narrow screens (ignored on desktop). */
  pane: 'ghosts' | 'quote' | 'panel';
  /** Page zoom (1 = 825px wide). `fit` keeps it matched to the stage width. */
  zoom: number;
  fit: boolean;
  /** Haunting pass: ghosts whose markers have already risen (once per quote load). */
  risen: OnceGuard;
  /** Last status seen per ghost, so a change from open to answered plays the banish effect once. */
  statusSeen: Map<string, string>;
  /** Last state kind seen per ledger line, so only a line that changed materialises. */
  rowKinds: Map<ComponentKey, string>;
  /** The total was pending at the last render. */
  wasPending: boolean;
  /** Lantern mode: the page is dimmed and a lantern follows the pointer. */
  lantern: boolean;
}

let scan: Scan | null = null;
/** "Your trip": kept across quotes and saved in localStorage. */
let prefs: TripPreferences = loadPrefs();
const app = document.getElementById('app') as HTMLElement;
const live = document.getElementById('live') as HTMLElement;
const siteTop = document.getElementById('site-top') as HTMLElement;
const siteBottom = document.getElementById('site-bottom') as HTMLElement;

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

// ── Atmosphere: Gentle mode, sound and the lantern ───────────────────────────

let settings: Settings = loadSettings();
const sound = createSound(browserAudio);

const effects = (): ReturnType<typeof resolveEffects> => resolveEffects(settings, osReducedMotion());

/** Make the page match the saved switches. Gentle mode is a body class plus the shared motion flag. */
function applySettings(fromGesture = false): void {
  setGentle(settings.gentle);
  document.body.classList.toggle('gentle', settings.gentle);
  sound.setEnabled(effects().sound, fromGesture);
  if (!effects().lantern) setLantern(false);
  syncHum();
  syncTools();
}

/** A sound plus its caption toast, so nothing depends on hearing it. Silent when sound is off. */
function cue(kind: Exclude<SoundKind, 'hum'>): void {
  if (sound.play(kind)) pushAlert('teal', 'Sound', captionFor(kind), { ms: 2500 });
}

/** A low hum while the true total is pending. */
function syncHum(): void {
  const pending = scan !== null && computeTotal(scan.session).status !== 'complete';
  if (pending && sound.enabled) {
    if (sound.startHum()) pushAlert('teal', 'Sound', captionFor('hum'), { ms: 2500 });
  } else {
    sound.stopHum();
  }
}

function setSetting(next: Partial<Settings>, message: string): void {
  settings = { ...settings, ...next };
  const saved = saveSettings(settings);
  applySettings(true);
  announce(saved ? message : `${message} Your browser would not save it, so it will reset when you close the page.`);
}

/** Keep the toggle buttons in step with the switches. */
function syncTools(): void {
  document.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => {
    const tool = b.dataset.tool;
    if (tool === 'sound') {
      b.setAttribute('aria-pressed', String(effects().sound));
      (b as HTMLButtonElement).disabled = settings.gentle;
      b.title = settings.gentle ? 'Sound is off in Gentle mode' : 'Synthesised sounds, off by default';
    } else if (tool === 'gentle') {
      b.setAttribute('aria-pressed', String(settings.gentle));
    } else if (tool === 'lantern') {
      b.hidden = !effects().lantern;
      b.setAttribute('aria-pressed', String(scan?.lantern === true));
    }
  });
}

/** Speaker and Gentle mode switches for the top bar. */
function toolToggles(): HTMLElement {
  return h(
    'div',
    { class: 'tb-tools', role: 'group', 'aria-label': 'Atmosphere' },
    h(
      'button',
      {
        class: 'btn small tool',
        type: 'button',
        'data-tool': 'sound',
        'aria-pressed': String(effects().sound),
        onclick: () => setSetting({ sound: !settings.sound }, `Sound is now ${settings.sound ? 'off' : 'on'}.`),
      },
      speakerIcon(),
      'Sound',
    ),
    h(
      'button',
      {
        class: 'btn small tool',
        type: 'button',
        'data-tool': 'gentle',
        'aria-pressed': String(settings.gentle),
        onclick: () => setSetting({ gentle: !settings.gentle }, `Gentle mode is now ${settings.gentle ? 'off' : 'on'}.`),
      },
      'Gentle mode',
    ),
  );
}

// Lantern: pointer and focus position, shared by every page's dim layer.
let lanternPoint: { x: number; y: number } | null = null;
let lanternFrame = 0;

function moveLantern(): void {
  lanternFrame = 0;
  const stage = document.getElementById('stage');
  if (!stage) return;
  const box = stage.getBoundingClientRect();
  const p = lanternPoint ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  stage.querySelectorAll<HTMLElement>('.page').forEach((pg) => {
    const dim = pg.querySelector<HTMLElement>('.lantern-dim');
    if (!dim) return;
    const r = pg.getBoundingClientRect();
    dim.style.setProperty('--lx', `${Math.round(p.x - r.left)}px`);
    dim.style.setProperty('--ly', `${Math.round(p.y - r.top)}px`);
  });
}

const queueLantern = (): void => {
  if (!lanternFrame) lanternFrame = requestAnimationFrame(moveLantern);
};

function wireLantern(stage: HTMLElement): void {
  stage.addEventListener('pointermove', (e) => {
    lanternPoint = { x: e.clientX, y: e.clientY };
    if (scan?.lantern) queueLantern();
  });
  stage.addEventListener('scroll', () => scan?.lantern && queueLantern(), { passive: true });
  stage.addEventListener('focusin', (e) => {
    const t = e.target as HTMLElement;
    if (!scan?.lantern || !t.matches?.('.mark, .pin')) return;
    lanternPoint = focusCentre(t.getBoundingClientRect(), { left: 0, top: 0 });
    queueLantern();
  });
}

function setLantern(on: boolean): void {
  const stage = document.getElementById('stage');
  const next = on && effects().lantern;
  if (scan) scan.lantern = next;
  stage?.classList.toggle('is-lantern', next);
  if (next) moveLantern();
  syncTools();
}

/**
 * One-time lantern sweep on first opening a quote: a veil slides down the pages in 1.2 s.
 * Any key or click ends it early. Returns true when it ran (the ghosts then rise as it passes).
 */
function playSweep(): boolean {
  const stage = document.getElementById('stage');
  if (!stage || !effects().lantern) return false;
  const pages = [...stage.querySelectorAll<HTMLElement>('.page')];
  if (pages.length === 0) return false;
  pages.forEach((pg, i) => {
    const { delayMs, durationMs } = pageSweep(i, pages.length, false);
    pg.querySelector<HTMLElement>('.lantern-dim')?.style.setProperty('--sw-delay', `${delayMs}ms`);
    pg.querySelector<HTMLElement>('.lantern-dim')?.style.setProperty('--sw-ms', `${durationMs}ms`);
  });
  stage.classList.add('is-sweeping');
  let timer = 0;
  const end = (): void => {
    window.clearTimeout(timer);
    stage.classList.remove('is-sweeping');
    document.removeEventListener('keydown', end, true);
    document.removeEventListener('pointerdown', end, true);
  };
  document.addEventListener('keydown', end, true);
  document.addEventListener('pointerdown', end, true);
  timer = window.setTimeout(end, SWEEP_MS + 100);
  return true;
}

// ── Landing ───────────────────────────────────────────────────────────────────

function renderLanding(message?: string): void {
  leaveLanding();
  scan = null;
  sound.stopHum();
  document.body.classList.add('is-landing');
  const page = buildLanding({ upload: (f, status) => void handleUpload(f, status), paintStrip }, message);
  stopLanding = page.cleanup;
  fill(siteTop, ...page.top);
  fill(app, ...page.main);
  fill(siteBottom, ...page.bottom);
  window.scrollTo({ top: 0 });
}

/** Stops the hero canvas and scroll listeners, and clears the landing nav and footer. */
let stopLanding: (() => void) | null = null;
function leaveLanding(): void {
  stopLanding?.();
  stopLanding = null;
  siteTop.replaceChildren();
  siteBottom.replaceChildren();
  document.body.classList.remove('is-landing');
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
          class: `mark tone-teal grp-claims claim strip-mark${i === 0 ? ` first glyph-${glyphSide(r, pw.words, pw.width)}` : ''}`,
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
  const line = h('p', { class: 'world-line', role: 'status' }, WORLD_LINES.scanning);
  status.after(line);
  try {
    say('Preparing your file…');
    const loaded = await loadPages(file, say);
    const { slices, pageOfSlice } = sliceCanvases(loaded);
    const tooBig = checkSliceSizes(slices);
    if (tooBig) {
      say(tooBig);
      return;
    }
    say(`Reading ${slices.length} slice${slices.length === 1 ? '' : 's'}… this can take up to a minute.`);
    const out = await postExtract(slices, pageOfSlice, say);
    if (!out.ok) {
      await openSample(
        'a',
        `${out.reason} Showing Quote A as a sample instead, so you can still see how Ghost Fare works.`,
      );
      return;
    }
    if (!looksLikeTravelQuote(out.result)) {
      say(NOT_A_QUOTE_MESSAGE);
      return;
    }
    const pages = loaded.canvases.map((c, i) => ({ url: loaded.urls[i] ?? '', width: c.width, height: c.height }));
    startScan(file.name, out.result, pages, null, loaded.notice);
    ocrPages(loaded.canvases, (m) => announce(m))
      .then((w) => setWords(w))
      .catch(() => setWords([]));
  } catch (err) {
    say(loadErrorMessage(err, file));
  } finally {
    line.remove();
  }
}

// ── Scan view ─────────────────────────────────────────────────────────────────

function startScan(title: string, extraction: Extraction, pages: PageInfo[], words: PageWords[] | null, notice: string | null): void {
  leaveLanding();
  scan = {
    title,
    extraction,
    session: newSession(extraction),
    pages,
    words,
    placements: new Map(),
    sourcePlacements: new Map(),
    selected: null,
    notice,
    summoned: new Set(),
    counted: new Set(),
    revealed: false,
    manualOpen: false,
    filter: 'all',
    tab: 'total',
    pane: 'quote',
    zoom: 1,
    fit: true,
    risen: new OnceGuard(),
    statusSeen: new Map(),
    rowKinds: new Map(),
    wasPending: false,
    lantern: false,
  };
  computePlacements();
  renderScan();
  window.scrollTo({ top: 0 });
  // A one-time lantern sweep reveals the page, and the ghosts rise as it passes them.
  summon(playSweep());
}

/** Label shown on a ghost. The marketing claim speaks for itself. */
function ghostLabel(g: UiGhost): string {
  return scan && isClaimGhost(g) ? claimSentence(scan.session.ghosts.length - 1) : g.label;
}

/**
 * Summon ghosts one by one (60 ms apart, the whole sequence within 1.5 s), the marketing claim first.
 * The header counter ticks up as each one appears. Reduced motion: all at once.
 */
function summon(swept = false): void {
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
    document.querySelectorAll<HTMLElement>(`[data-ghost="${CSS.escape(id)}"]`).forEach((el) => el.classList.remove('pre'));
    riseMarkers(sc, id);
    renderBar();
  };
  /** Once every ghost is in: one red card for the marketing claim, one amber card for unpriced costs. */
  const summary = (): void => {
    if (scan !== sc) return;
    const total = computeTotal(sc.session);
    const unknown = total.status === 'pending' ? total.unknownKeys.length : 0;
    const claim = sc.session.ghosts.find(isClaimGhost);
    if (sc.session.ghosts.length === 0) {
      pushAlert('teal', NO_GHOSTS_TEXT, 'The ledger shows only the amounts the quote states.');
      return;
    }
    if (claim) pushAlert('red', 'Claim contradicted', claimSentence(sc.session.ghosts.length - 1));
    if (unknown > 0) pushAlert('amber', 'Costs not priced', `${unknown} part${unknown === 1 ? '' : 's'} of the price ${unknown === 1 ? 'has' : 'have'} no confirmed amount yet.`);
  };
  if (order.length > 0) cue('breath');
  if (reducedMotion()) {
    order.forEach((g) => reveal(g.id));
    summary();
    return;
  }
  // Ghosts rise 60 ms apart in reading order. The whole sequence settles within 1.5 s.
  const stagger = riseSchedule(order.length, false);
  // During the lantern sweep a placed ghost rises as the veil passes its line; the rest keep the stagger.
  const delays = order.map((g, i) => {
    const pl = swept ? sc.placements.get(g.id) : null;
    const page = pl ? sc.pages[pl.page] : undefined;
    if (!pl || !page) return stagger.delays[i]!;
    return sweepRiseDelay(pl.page, sc.pages.length, (pl.rects[0]?.y0 ?? 0) / page.height, false);
  });
  order.forEach((g, i) => window.setTimeout(() => reveal(g.id), delays[i]!));
  window.setTimeout(summary, Math.max(0, ...delays) + EFFECT_MS.rise + 100);
}

/** A ghost's markers rise off their words, once per quote load. No-op until the markers exist. */
function riseMarkers(sc: Scan, id: string): void {
  const marks = document.querySelectorAll<HTMLElement>(`.mark[data-ghost="${CSS.escape(id)}"]`);
  if (marks.length === 0 || !sc.risen.claim(id)) return;
  marks.forEach((el) => {
    el.classList.remove('pre');
    pulse(el, 'rising', EFFECT_MS.rise + 100);
  });
}

/**
 * Uploads place their ghosts after OCR, long after the summon. Markers for ghosts that were
 * summoned but have not risen yet are created hidden, then rise on the same stagger.
 */
function riseLate(sc: Scan, ids: string[]): void {
  if (ids.length === 0) return;
  if (reducedMotion()) {
    ids.forEach((id) => riseMarkers(sc, id));
    return;
  }
  const { delays } = riseSchedule(ids.length, false);
  ids.forEach((id, i) =>
    window.setTimeout(() => {
      if (scan === sc) riseMarkers(sc, id);
    }, delays[i]),
  );
}

function computePlacements(): void {
  if (!scan) return;
  scan.placements = new Map();
  scan.sourcePlacements = new Map();
  if (!scan.words) return;
  for (const g of scan.session.ghosts) {
    const each = placeSources(g.sources, scan.words);
    scan.sourcePlacements.set(g.id, each);
    scan.placements.set(g.id, firstPlacement(each));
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

// ── Alerts ────────────────────────────────────────────────────────────────────

type AlertKind = 'red' | 'amber' | 'green' | 'teal';
const ALERT_MS = 6000;

/**
 * A card in the top-right alert stack. Newest on top, at most four, each fades after `ms`.
 * `watch` restarts the timer whenever the body text changes (used for upload progress).
 */
function pushAlert(kind: AlertKind, title: string, body: string, opts: { ms?: number; watch?: boolean } = {}): HTMLElement | null {
  const stack = document.getElementById('alerts');
  if (!stack) return null;
  const bodyEl = h('p', { class: 'alert-b' }, body);
  let timer = 0;
  const li = h(
    'li',
    { class: `alert al-${kind}` },
    ghostIcon(16),
    h('p', { class: 'alert-t' }, title),
    h('button', { class: 'alert-x', type: 'button', 'aria-label': 'Dismiss alert', onclick: () => dismiss() }, '×'),
    bodyEl,
  );
  const dismiss = (): void => {
    window.clearTimeout(timer);
    li.classList.add('is-leaving');
    window.setTimeout(() => li.remove(), 400);
  };
  const arm = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(dismiss, opts.ms ?? ALERT_MS);
  };
  arm();
  if (opts.watch) new MutationObserver(arm).observe(bodyEl, { childList: true, characterData: true, subtree: true });
  stack.prepend(li);
  while (stack.children.length > 4) stack.lastElementChild?.remove();
  return bodyEl;
}

// ── Scan workspace ────────────────────────────────────────────────────────────

const PAGE_W = 825;
const narrow = (): boolean => window.matchMedia('(max-width: 1099px)').matches;
let stageObserver: ResizeObserver | null = null;

const crumbs = (current: string): HTMLElement =>
  h(
    'nav',
    { 'aria-label': 'Breadcrumb' },
    h(
      'ol',
      { class: 'crumbs' },
      h('li', {}, h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); goHome(); } }, 'Quotes')),
      h('li', {}, h('span', { 'aria-current': 'page' }, current)),
    ),
  );

function renderScan(): void {
  if (!scan) return;
  const sc = scan;
  const fileInput = h('input', {
    class: 'file-input',
    type: 'file',
    accept: 'application/pdf,image/*',
    tabindex: '-1',
    'aria-label': 'Upload a quote',
    onchange: (e: Event) => {
      const input = e.target as HTMLInputElement;
      const f = input.files?.[0];
      input.value = '';
      if (!f) return;
      const body = pushAlert('teal', 'Reading your quote', 'Preparing your file…', { ms: 90000, watch: true });
      void handleUpload(f, body ?? h('p'));
    },
  }) as HTMLInputElement;

  const sampleKey = (['a', 'b', 'c'] as const).find((k) => SAMPLES[k].title === sc.title);
  const seg = (label: string, value: Scan['filter']): HTMLElement =>
    h('button', { type: 'button', 'data-filter': value, 'aria-pressed': String(sc.filter === value), onclick: () => setFilter(value) }, label);

  fill(
    app,
    h(
      'div',
      { class: 'ws', 'data-pane': sc.pane },
      h(
        'header',
        { class: 'topbar' },
        wordmark((e) => {
          e.preventDefault();
          goHome();
        }),
        crumbs(sc.title),
        sampleKey
          ? h(
              'nav',
              { class: 'qswitch', 'aria-label': 'Sample quotes' },
              ...(['a', 'b', 'c'] as const).map((k) =>
                h('a', { href: `#scan=${k}`, ...(k === sampleKey ? { 'aria-current': 'page' } : {}) }, k.toUpperCase()),
              ),
            )
          : null,
        h('p', { class: 'tb-pills', id: 'pills' }),
        h(
          'div',
          { class: 'tb-actions' },
          toolToggles(),
          h('button', { class: 'btn', type: 'button', onclick: () => fileInput.click() }, 'Upload'),
          h('a', { class: 'btn', href: '#seance' }, 'Compare'),
          h('button', { class: 'btn primary', type: 'button', onclick: showMessage }, 'Draft message'),
          fileInput,
        ),
      ),
      sc.notice ? h('p', { class: 'notice banner', role: 'status' }, sc.notice) : null,
      h(
        'div',
        { class: 'ws-body' },
        h('aside', { class: 'rail', id: 'index-panel', 'aria-labelledby': 'index-h' }),
        h(
          'div',
          { class: 'stage-wrap' },
          // Nothing floats over the page. Legend and status sit in a bar above it, alerts in a shelf
          // under the bar (the page shifts down while they show), actions and zoom in a dock below.
          h(
            'div',
            { class: 'stage-top' },
            h('aside', { class: 'ov-legend', id: 'legend', 'aria-label': 'Legend' }),
            h(
              'div',
              { class: 'stage-tools' },
              h('p', { class: 'chipbox ov-chip' }, h('span', { class: 'dot', style: '--c: var(--ecto)' }), `${sc.title} · priced for ${sc.session.sharedFor} sharing`),
              h('div', { class: 'chipbox seg', role: 'group', 'aria-label': 'Show ghosts' }, seg('All', 'all'), seg('Open', 'open'), seg('Answered', 'answered')),
              h(
                'button',
                {
                  class: 'chipbox lantern-btn',
                  type: 'button',
                  'data-tool': 'lantern',
                  'aria-pressed': 'false',
                  title: 'Dim the page and light it with a lantern. Ghost wording still glows.',
                  onclick: () => setLantern(!sc.lantern),
                },
                'Lantern',
              ),
            ),
          ),
          h('ul', { class: 'alerts', id: 'alerts', 'aria-live': 'polite', 'aria-label': 'Alerts' }),
          h(
            'div',
            { class: 'stage', id: 'stage', tabindex: '0', role: 'region', 'aria-label': `${sc.title}: quote pages with ghosts` },
            h('div', { id: 'pages' }),
          ),
          h(
            'div',
            { class: 'stage-dock' },
            h(
              'div',
              { class: 'ov-actions' },
              h('button', { class: 'btn big', type: 'button', onclick: showMessage }, ghostIcon(16), 'Draft message to agency'),
              h('a', { class: 'btn big', href: '#seance' }, ghostIcon(16), 'Hold a séance'),
            ),
            h(
              'div',
              { class: 'ov-zoom', role: 'group', 'aria-label': 'Zoom' },
              h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => setZoom(sc.zoom - 0.15, false) }, '−'),
              h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => setZoom(sc.zoom + 0.15, false) }, '+'),
              h('button', { type: 'button', 'aria-label': 'Fit width', onclick: () => setZoom(fitZoom(), true) }, 'Fit'),
            ),
          ),
        ),
        h(
          'aside',
          { class: 'rpanel', 'aria-label': 'Quote details' },
          h('div', {
            class: 'rp-resize',
            role: 'separator',
            'aria-orientation': 'vertical',
            'aria-label': 'Resize panel',
            'aria-valuemin': '320',
            'aria-valuemax': '520',
            'aria-valuenow': String(RP_DEFAULT),
            tabindex: '0',
          }),
          h(
            'div',
            { class: 'rp-head' },
            h('p', { class: 'rp-label', id: 'rp-label' }, h('span', { class: 'sec-no', id: 'rp-no', 'aria-hidden': 'true' }, '04 / '), 'True total'),
            h('button', { class: 'btn small ghosty rp-close', type: 'button', onclick: () => setPane('quote') }, 'Close'),
          ),
          h(
            'div',
            { class: 'rp-tabs', role: 'tablist', 'aria-label': 'Panel' },
            ...TABS.map((t) =>
              h('button', { role: 'tab', id: `tab-${t.id}`, 'aria-controls': t.panel, type: 'button', onclick: () => setTab(t.id) }, t.title),
            ),
          ),
          h('section', { class: 'trip', id: 'trip', 'aria-label': 'Your trip' }),
          h(
            'div',
            { class: 'rp-body' },
            h('section', { id: 'total-panel', class: 'tabpanel', role: 'tabpanel', 'aria-labelledby': 'tab-total' }),
            h('section', { id: 'ghost-panel', class: 'tabpanel', role: 'tabpanel', 'aria-labelledby': 'tab-ghost' }),
            h('section', { id: 'ask-panel', class: 'tabpanel', role: 'tabpanel', 'aria-labelledby': 'tab-message' }),
          ),
        ),
      ),
      h(
        'nav',
        { class: 'mobbar', 'aria-label': 'Workspace views' },
        h('button', { type: 'button', 'data-pane': 'ghosts', onclick: () => setPane(scan?.pane === 'ghosts' ? 'quote' : 'ghosts') }, 'Ghosts'),
        h('button', { type: 'button', 'data-pane': 'quote', onclick: () => setPane('quote') }, 'Quote'),
        h('button', { type: 'button', 'data-pane': 'panel', onclick: () => (scan?.pane === 'panel' ? setPane('quote') : (setTab(scan?.tab ?? 'total'), setPane('panel'))) }, 'Total'),
      ),
    ),
  );
  wireResize();
  wireTabs();
  const stage = document.getElementById('stage') as HTMLElement;
  wireLantern(stage);
  stageObserver?.disconnect();
  if (typeof ResizeObserver === 'function') {
    stageObserver = new ResizeObserver(() => {
      if (scan?.fit) setZoom(fitZoom(), true);
    });
    stageObserver.observe(stage);
  }
  renderPages();
  renderAll();
  setTab(sc.tab);
  setPane(sc.pane);
  setZoom(fitZoom(), true);
  applySettings();
}

const TABS = [
  { id: 'total', title: 'True total', panel: 'total-panel', label: 'True total' },
  { id: 'ghost', title: 'Ghost', panel: 'ghost-panel', label: 'Ghost' },
  { id: 'message', title: 'Message', panel: 'ask-panel', label: 'Message' },
] as const;
const RP_DEFAULT = 380;

function setTab(tab: Scan['tab']): void {
  if (!scan) return;
  scan.tab = tab;
  for (const t of TABS) {
    const btn = document.getElementById(`tab-${t.id}`);
    const panel = document.getElementById(t.panel);
    btn?.setAttribute('aria-selected', String(t.id === tab));
    btn?.setAttribute('tabindex', t.id === tab ? '0' : '-1');
    if (panel) panel.hidden = t.id !== tab;
  }
  // The label keeps its own text node; "04 / " is a separate span shown on the True total tab only.
  const label = document.getElementById('rp-label');
  if (label) {
    const text = TABS.find((t) => t.id === tab)?.label ?? '';
    const node = [...label.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
    if (node) node.textContent = text;
    else label.append(text);
    const no = document.getElementById('rp-no');
    if (no) no.hidden = tab !== 'total';
  }
}

function wireTabs(): void {
  const list = document.querySelector<HTMLElement>('.rp-tabs');
  list?.addEventListener('keydown', (e) => {
    const i = TABS.findIndex((t) => t.id === scan?.tab);
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const t = TABS[(next + TABS.length) % TABS.length]!;
    setTab(t.id);
    document.getElementById(`tab-${t.id}`)?.focus();
  });
}

function setPane(pane: Scan['pane']): void {
  if (!scan) return;
  scan.pane = pane;
  document.querySelector<HTMLElement>('.ws')?.setAttribute('data-pane', pane);
  document.querySelectorAll<HTMLElement>('.mobbar button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pane === pane)));
}

function showMessage(): void {
  if (!scan) return;
  setTab('message');
  setPane('panel');
  (document.getElementById('ask-h') as HTMLElement | null)?.focus({ preventScroll: true });
}

/** Drag or arrow keys on the left edge of the right panel. Clamped to 320–520px. */
function wireResize(): void {
  const handle = document.querySelector<HTMLElement>('.rp-resize');
  const ws = document.querySelector<HTMLElement>('.ws');
  if (!handle || !ws) return;
  const set = (w: number): void => {
    const px = Math.min(520, Math.max(320, Math.round(w)));
    ws.style.setProperty('--rp-w', `${px}px`);
    handle.setAttribute('aria-valuenow', String(px));
  };
  handle.addEventListener('pointerdown', (e) => {
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('is-drag');
  });
  handle.addEventListener('pointermove', (e) => {
    if (handle.hasPointerCapture(e.pointerId)) set(window.innerWidth - e.clientX);
  });
  const end = (e: PointerEvent): void => {
    handle.classList.remove('is-drag');
    if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('keydown', (e) => {
    const cur = Number(handle.getAttribute('aria-valuenow'));
    if (e.key === 'ArrowLeft') set(cur + 16);
    else if (e.key === 'ArrowRight') set(cur - 16);
    else return;
    e.preventDefault();
  });
}

/** Zoom that makes the page fit the stage width, never above 100%. */
function fitZoom(): number {
  const stage = document.getElementById('stage');
  if (!stage) return 1;
  const cs = getComputedStyle(stage);
  const room = stage.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
  return room > 0 ? Math.min(1, room / PAGE_W) : 1;
}

function setZoom(z: number, fit: boolean): void {
  if (!scan) return;
  scan.zoom = Math.min(2.5, Math.max(0.3, z));
  scan.fit = fit;
  document.getElementById('pages')?.style.setProperty('--zoom', String(scan.zoom));
}

function setFilter(f: Scan['filter']): void {
  if (!scan) return;
  scan.filter = f;
  document.querySelectorAll<HTMLElement>('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === f)));
  refreshGhostStates();
  announce(f === 'all' ? 'Showing all ghosts.' : f === 'open' ? 'Showing open ghosts only.' : 'Showing answered ghosts only.');
}

function renderPages(): void {
  if (!scan) return;
  const sc = scan;
  const host = document.getElementById('pages') as HTMLElement;
  host.replaceChildren();
  const unplaced = unplacedByPage(sc.session.ghosts, sc.placements, sc.pages.length);
  const lateIds = new Set<string>();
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
    // Lantern layers: hidden until Lantern mode or the first-open sweep. They sit under the markers and take no clicks.
    wrap.append(h('span', { class: 'lantern-dim', 'aria-hidden': 'true' }, h('span', { class: 'lantern-disc' }), h('span', { class: 'lantern-sweep' })));
    const pins = h('ul', { class: 'pins' });
    const pinIds = new Set(unplaced.get(i) ?? []);
    const pageWords = sc.words?.find((w) => w.page === i)?.words ?? [];
    sc.session.ghosts.forEach((g, gi) => {
      // A merged ghost has one marker per source. Every marker selects the same ghost.
      const each = sc.sourcePlacements.get(g.id) ?? [];
      const here = each.map((pl, si) => ({ pl, si })).filter((x): x is { pl: Placement; si: number } => x.pl !== null && x.pl.page === i);
      if (here.length > 0) {
        const label = ghostLabel(g);
        const claim = isClaimGhost(g);
        // Summoned but not yet risen (an upload whose words arrived late): hidden until it rises.
        const late = sc.summoned.has(g.id) && !sc.risen.has(g.id);
        if (late) lateIds.add(g.id);
        const pre = !sc.summoned.has(g.id) || (late && !reducedMotion()) ? ' pre' : '';
        for (const { pl, si } of here) {
          const src = g.sources[si]!;
          const chipLabel = g.sources.length > 1 ? `${label} · ${si + 1} of ${g.sources.length}` : label;
          pl.rects.forEach((r, ri) => {
            const first = ri === 0;
            const right = (r.x0 + r.x1) / 2 / p.width > 0.55 ? ' anchor-right' : '';
            const side = first ? ` glyph-${glyphSide(r, pageWords, p.width)}` : '';
            const el = h(
              first ? 'button' : 'span',
              {
                class: `mark tone-${toneOf(g.category)} ${grp(g)}${claim ? ' claim' : ''}${first ? ' first' : ''}${right}${side}${pre}`,
                'data-ghost': g.id,
                'data-source': String(si),
                style: `left:${(r.x0 / p.width) * 100}%;top:${(r.y0 / p.height) * 100}%;width:${((r.x1 - r.x0) / p.width) * 100}%;height:${((r.y1 - r.y0) / p.height) * 100}%;--d:${(gi % 8) * 400}ms`,
                ...(first
                  ? {
                      type: 'button',
                      'aria-label': markerAria(g, label, src.text, si),
                      onclick: (e: Event) => select(g.id, e.currentTarget as HTMLElement),
                    }
                  : { 'aria-hidden': 'true' }),
              },
              first ? h('span', { class: 'glyph' }, ghostIcon(20)) : null,
              first
                ? h('span', { class: 'chip' }, ghostIcon(), h('span', { class: 'lbl' }, chipLabel), h('span', { class: 'ban' }, '✓ Banished'))
                : null,
            );
            wrap.append(el);
          });
        }
      } else if (pinIds.has(g.id)) {
        pins.append(
          h(
            'li',
            {},
            h(
              'button',
              {
                type: 'button',
                class: `pin tone-${toneOf(g.category)} ${grp(g)}${sc.summoned.has(g.id) ? '' : ' pre'}`,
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
    add(
      host,
      pins.childElementCount > 0
        ? h('div', { class: 'pins-wrap' }, h('p', { class: 'pins-note' }, `Ghosts pinned to page ${i + 1}:`), pins)
        : null,
      wrap,
    );
  });
  riseLate(sc, [...lateIds]);
  refreshGhostStates();
}

const grp = (g: UiGhost): string => `grp-${groupOf(g.category)}`;

const markerAria = (g: UiGhost, label: string, text: string, index: number): string =>
  `${g.status === 'open' ? 'Ghost' : 'Banished ghost'}: ${label}${g.sources.length > 1 ? `, place ${index + 1} of ${g.sources.length}` : ''}. "${text.slice(0, 80)}". Open details.`;

function refreshGhostStates(): void {
  if (!scan) return;
  const sc = scan;
  const byId = new Map(sc.session.ghosts.map((g) => [g.id, g]));
  // A ghost that has just gone from open to answered plays the banish effect once.
  const banished: string[] = [];
  sc.session.ghosts.forEach((g) => {
    if (sc.statusSeen.get(g.id) === 'open' && g.status !== 'open') banished.push(g.id);
    sc.statusSeen.set(g.id, g.status);
  });
  document.querySelectorAll<HTMLElement>('[data-ghost]').forEach((el) => {
    const g = byId.get(el.dataset.ghost ?? '');
    if (!g) return;
    el.classList.toggle('is-answered', g.status !== 'open');
    el.classList.toggle('is-selected', sc.selected === g.id);
    if (el.matches('.ix')) {
      if (sc.selected === g.id) el.setAttribute('aria-current', 'true');
      else el.removeAttribute('aria-current');
    }
    if (el.matches('.mark, .pin')) {
      const hide = sc.filter === 'open' ? g.status !== 'open' : sc.filter === 'answered' ? g.status === 'open' : false;
      el.classList.toggle('is-filtered', hide);
    }
    if (el.matches('button.mark')) {
      const si = Number(el.dataset.source ?? '0');
      el.setAttribute('aria-label', markerAria(g, ghostLabel(g), g.sources[si]?.text ?? g.sourceText, si));
    }
  });
  banished.forEach((id) => banishFx(id));
  if (banished.length > 0) cue('chime');
}

/**
 * The banish effect: the halo fades, a few wisps drift up off the ghost's glyph and the queue
 * card shows its "Banished" mark. The hollow glyph and the dimmed card are plain CSS state.
 * Nothing runs under reduced motion: the final state is already showing.
 */
function banishFx(id: string): void {
  if (reducedMotion()) return;
  const q = CSS.escape(id);
  const marks = [...document.querySelectorAll<HTMLElement>(`.mark.first[data-ghost="${q}"]`)];
  marks.forEach((el) => {
    pulse(el, 'banishing', EFFECT_MS.wisps + 100);
    const glyph = el.querySelector<HTMLElement>('.glyph');
    if (!glyph) return;
    const seed = scan?.session.ghosts.findIndex((g) => g.id === id) ?? 0;
    const wisps = h(
      'span',
      { class: 'wisps', 'aria-hidden': 'true' },
      ...wispSpecs(seed, false).map((w) => h('span', { class: 'wisp', style: `--dx:${w.dx}px;--wd:${w.delay}ms;--ws:${w.size}px` })),
    );
    glyph.append(wisps);
    window.setTimeout(() => wisps.remove(), EFFECT_MS.wisps + 200);
  });
  document.querySelectorAll<HTMLElement>(`.ix[data-ghost="${q}"]`).forEach((el) => pulse(el, 'just-banished', 700));
}

/** Scroll the ghost's marker to the middle of the stage and give it a brief ping. */
function focusMarker(id: string): void {
  const el = document.querySelector<HTMLElement>(`.mark.first[data-ghost="${CSS.escape(id)}"], .pin[data-ghost="${CSS.escape(id)}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
  pulse(el, 'ping', EFFECT_MS.ping + 200);
}

// ── Selection and ghost tab ───────────────────────────────────────────────────

let opener: HTMLElement | null = null;

function select(id: string, from: HTMLElement | null): void {
  if (!scan) return;
  scan.selected = id;
  opener = from;
  document.querySelectorAll<HTMLElement>(`.mark[data-ghost="${CSS.escape(id)}"]`).forEach((el) => pulse(el, 'shiver', EFFECT_MS.shiver + 20));
  renderGhostPanel(true);
  setTab('ghost');
  setPane('panel');
  refreshGhostStates();
  (document.getElementById('ghost-h') as HTMLElement | null)?.focus({ preventScroll: true });
}

function closePanel(): void {
  if (!scan) return;
  scan.selected = null;
  renderGhostPanel(false);
  setTab('total');
  setPane('quote');
  refreshGhostStates();
  opener?.focus();
}

function renderGhostPanel(focus: boolean): void {
  if (!scan) return;
  const panel = document.getElementById('ghost-panel') as HTMLElement;
  const g = scan.session.ghosts.find((x) => x.id === scan?.selected);
  if (!g) {
    fill(panel, h('div', { class: 'card static empty-state' }, emptyGhost(), h('h2', { id: 'ghost-h', tabindex: '-1' }, 'No ghost selected'), h('p', {}, 'Pick a ghost in the list, or click one on the quote, to see what it says, why it matters and the question to ask.')));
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
    const sc = scan;
    scan.session = answerGhost(scan.session, g.id, a);
    const now = scan.session.ghosts.find((x) => x.id === g.id);
    renderAll();
    renderGhostPanel(true);
    refreshGhostStates();
    const t = computeTotal(scan.session);
    announce(
      `${a.kind === 'unclear' ? 'Marked as still unclear' : a.kind === 'reset' ? 'Answer cleared' : 'Answer saved'}. Ghost is now ${now?.status ?? 'open'}. Total is ${t.status === 'complete' ? formatINR(t.totalPaise) : 'pending'}.`,
    );
    if (scan !== sc) return;
    const part = g.componentKey ? componentLabel(g.componentKey).replace(/ \(.*\)/, '') : null;
    if (a.kind === 'amount') {
      pushAlert('green', 'Ghost banished', `${ghostLabel(g)} · ${part ? `${part} set to ${formatINR(a.paise)}` : `${formatINR(a.paise)} noted`}`);
    } else if (a.kind === 'included') {
      pushAlert('green', 'Ghost banished', `${ghostLabel(g)} · ${part ? `${part} is included` : 'confirmed as included'}`);
    } else if (a.kind === 'unclear') {
      pushAlert('amber', 'Still unclear', `${ghostLabel(g)} · the agency’s answer did not settle it`);
    }
  };
  const save = (): void => {
    const parsed = parseAmount(input.value);
    if (!parsed.ok) {
      err.textContent = parsed.message;
      input.focus();
      return;
    }
    apply({ kind: 'amount', paise: parsed.paise });
  };
  const matches = matchedPreferences(g, prefs);
  const statusText =
    g.status === 'open' ? (g.unclear ? 'Open: the agency’s answer was unclear' : 'Open') : g.status === 'answered' ? 'Answered' : 'Confirmed included';
  const statusClass = g.status === 'open' ? (g.unclear ? 'p-amber' : 'p-teal') : 'p-green';

  fill(
    panel,
    h(
      'div',
      { class: `card static ${grp(g)}` },
      h(
        'div',
        { class: 'g-head' },
        h('h2', { id: 'ghost-h', tabindex: '-1' }, ghostIcon(), ghostLabel(g)),
        h('button', { class: 'btn small ghosty', type: 'button', onclick: closePanel }, 'Close'),
      ),
      h('p', {}, h('span', { class: `st ${statusClass}` }, statusText)),
      g.sources.length > 1
        ? h('p', { class: 'places' }, `${g.sources.length} places in the quote`)
        : null,
      matches.length > 0
        ? h('p', { class: 'matters' }, h('span', { class: 'st p-teal' }, 'Matters for you'), ` ${matches.map((k) => PREF_LABEL[k]).join(', ')}`)
        : null,
      h('h3', {}, g.sources.length > 1 ? 'What the quote says, in each place' : 'What the quote says'),
      ...g.sources.map((src) => h('blockquote', {}, src.text)),
      pl === null
        ? h(
            'p',
            { class: 'fine' },
            scan.words === null
              ? 'Still finding this wording on the page. The ghost is pinned to the slice for now.'
              : 'We could not find this exact wording on the page image, so the ghost is pinned beside the slice instead.',
          )
        : null,
    ),
    h('div', { class: 'card static' }, h('h3', { style: 'margin-top:0' }, 'Why it matters'), h('p', {}, g.reason)),
    h(
      'div',
      { class: 'card static' },
      h('h3', { style: 'margin-top:0' }, 'Question for the agency'),
      h('p', { class: 'question' }, g.question),
      g.note ? h('p', { class: 'note' }, g.note) : null,
    ),
    h(
      'div',
      { class: 'card static' },
      h('h3', { style: 'margin-top:0' }, 'The agency’s answer'),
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
    ),
  );
  panel.onkeydown = (e) => {
    if (e.key === 'Escape') closePanel();
  };
  if (focus) (document.getElementById('ghost-h') as HTMLElement).focus({ preventScroll: true });
}

// ── Counters, legend, panels ──────────────────────────────────────────────────

function renderAll(): void {
  renderBar();
  renderTotal();
  renderIndex();
  renderAsk();
  renderGhostPanel(false);
  renderTrip();
}

// ── Your trip ─────────────────────────────────────────────────────────────────

let tripOpen = false;

/** Change a preference, save it, and refresh everything it touches. Never hides a ghost. */
function setPrefs(next: TripPreferences, message: string): void {
  prefs = next;
  const saved = savePrefs(prefs);
  renderTrip();
  if (scan) {
    renderIndex();
    renderBar();
    renderTotal();
  }
  announce(saved ? message : `${message} Your browser would not save it, so it will reset when you close the page.`);
}

/**
 * "Your trip": four toggles that move the ghosts that matter to you to the top of the queue,
 * and an optional budget. Personalisation only: no ghost is hidden and no price is added.
 */
function renderTrip(): void {
  const host = document.getElementById('trip');
  if (!host) return;
  const err = h('p', { class: 'error', role: 'alert' });
  const budget = h('input', {
    id: 'budget',
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    placeholder: 'e.g. 2,50,000',
    'aria-describedby': 'budget-help',
    value: prefs.budgetPaise === null ? '' : prefs.budgetPaise % 100 === 0 ? String(prefs.budgetPaise / 100) : (prefs.budgetPaise / 100).toFixed(2),
  }) as HTMLInputElement;
  const toggle = (key: PrefKey): HTMLElement =>
    h(
      'button',
      {
        type: 'button',
        class: 'tog',
        'aria-pressed': String(prefs[key]),
        onclick: () => setPrefs({ ...prefs, [key]: !prefs[key] }, `${PREF_LABEL[key]} is now ${prefs[key] ? 'off' : 'on'}. Ghosts that matter for you come first.`),
      },
      PREF_LABEL[key],
    );
  const details = h(
    'details',
    { ontoggle: (e: Event) => (tripOpen = (e.currentTarget as HTMLDetailsElement).open) },
    h('summary', {}, h('span', { class: 'trip-t' }, 'Your trip'), h('span', { class: 'trip-s' }, tripSummary(prefs, PREF_LABEL))),
    h('div', { class: 'togs', role: 'group', 'aria-label': 'What matters to you' }, ...PREF_KEYS.map(toggle)),
    h(
      'form',
      {
        class: 'budget-form',
        onsubmit: (e: Event) => {
          e.preventDefault();
          const parsed = parseBudget(budget.value);
          if (!parsed.ok) {
            err.textContent = parsed.message;
            budget.focus();
            return;
          }
          err.textContent = '';
          setPrefs({ ...prefs, budgetPaise: parsed.paise }, parsed.paise === null ? 'Budget cleared.' : `Budget set to ${formatINR(parsed.paise)}.`);
        },
      },
      h('label', { for: 'budget' }, 'My budget (₹)'),
      h('p', { id: 'budget-help', class: 'fine' }, 'Optional. Compared with the true total once every cost is known.'),
      h('div', { class: 'budget-row' }, budget, h('button', { class: 'btn small', type: 'submit' }, 'Save')),
      err,
    ),
  ) as HTMLDetailsElement;
  if (tripOpen) details.setAttribute('open', '');
  fill(host, details);
}

let shownCount = -1;

function renderBar(): void {
  if (!scan) return;
  const sc = scan;
  // The counter only counts ghosts that have been summoned, so it ticks up with the reveal.
  const open = openGhosts(sc.session).filter((g) => sc.summoned.has(g.id)).length;
  const total = computeTotal(sc.session);
  const state = badgeState(sc.session.ghosts.length, sc.summoned.size, open);
  const banished = sc.session.ghosts.filter((g) => g.status !== 'open').length;
  const unknown = total.status === 'pending' ? total.unknownKeys.length : 0;
  const first = h(
    'span',
    { class: 'st p-teal', id: 'badge' },
    'text' in state ? state.text : `${state.open} ghost${state.open === 1 ? '' : 's'}`,
  );
  const bar = budgetSentence(budgetCheck(total, prefs.budgetPaise));
  const pills = document.getElementById('pills');
  if (pills) {
    fill(
      pills,
      first,
      sc.session.ghosts.length > 0 ? h('span', { class: 'st p-green' }, `${banished} banished`) : null,
      sc.session.ghosts.length > 0 && openGhosts(sc.session).length === 0 ? h('span', { class: 'st p-green at-peace' }, 'At peace') : null,
      h('span', { class: `st ${unknown > 0 ? 'p-amber' : 'p-green'}` }, `${unknown} unknown cost${unknown === 1 ? '' : 's'}`),
      h('span', { class: 'st', id: 'bar-total' }, total.status === 'complete' ? `Total ${formatINR(total.totalPaise)}` : 'Total pending'),
      bar ? h('span', { class: `st p-${bar.tone}`, id: 'bar-budget' }, bar.text) : null,
    );
    if (open !== shownCount) pulse(first, 'tick', 300);
  }
  shownCount = open;

  const count = (id: GroupId): number => sc.session.ghosts.filter((g) => groupOf(g.category) === id && g.status === 'open').length;
  const legend = document.getElementById('legend');
  if (legend) {
    const row = (color: string, text: string, n: number): HTMLElement =>
      h('li', { class: 'lg' }, h('span', { class: 'dot', style: `--c: ${color}` }), h('span', {}, text), h('span', { class: 'n' }, String(n)));
    fill(
      legend,
      h('h2', { class: 'sr-only' }, 'Legend'),
      h(
        'ul',
        { class: 'lg-list' },
        row('var(--amber)', 'Costs not priced', count('costs')),
        row('var(--ecto)', 'Conditions', count('conditions')),
        row('var(--red)', 'Claims vs fine print', count('claims')),
        row('var(--green)', 'Banished', banished),
      ),
    );
  }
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
                const parsed = parseAmount(input.value);
                if (!parsed.ok) {
                  err.textContent = parsed.message;
                  return;
                }
                commit({ kind: 'amount', paise: parsed.paise });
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
  const counts: Array<[HTMLElement, number, number]> = [];
  const motion = materialiseTiming(reducedMotion());

  // One table row per component. Unknown stays unknown; it is never shown as zero.
  const rows = sc.session.components.map((c) => {
    let value: HTMLElement;
    let state: HTMLElement;
    // A line whose state just changed materialises, then its amount counts up.
    const prevKind = sc.rowKinds.get(c.key);
    const changed = prevKind !== undefined && prevKind !== c.state.kind && motion.fadeMs > 0;
    sc.rowKinds.set(c.key, c.state.kind);
    if (c.state.kind === 'amount') {
      const paise = c.state.paise;
      const amt = h('span', { class: 'amt', 'aria-hidden': 'true' }, formatINR(paise));
      if (!sc.counted.has(c.key)) {
        const delay = changed ? motion.countDelayMs : 0;
        if (delay > 0) amt.textContent = formatINR(0);
        counts.push([amt, paise, delay]);
      }
      sc.counted.add(c.key);
      value = h('span', { class: 'val' }, amt, h('span', { class: 'sr-only' }, formatINR(paise)));
      state = h('span', { class: 'st p-green' }, 'Confirmed');
    } else {
      sc.counted.delete(c.key);
      const inc = c.state.kind === 'included';
      value = h('span', { class: `val ${inc ? '' : 'unk'}` }, inc ? 'Included' : 'Not priced');
      state = h('span', { class: `st ${inc ? 'p-green' : 'p-amber'}` }, inc ? 'Included' : 'Unknown');
    }
    const key = c.key;
    // One short line per component. The full label is the tooltip and is read out by screen readers.
    const short = componentShortLabel(key);
    const full = h('span', { class: 'sr-only' }, c.label === short ? '' : `. ${c.label}`);
    const name =
      c.state.kind === 'unknown'
        ? h('button', { class: 'linkish', type: 'button', title: c.label, onclick: (e: Event) => openComponent(key, e.currentTarget as HTMLElement) }, short, full)
        : h('span', { title: c.label }, short, full);
    return h(
      'tr',
      { class: `s-${c.state.kind}${changed ? ' materialise' : ''}` },
      h('td', { class: 'comp' }, name),
      h('td', { class: 'cell-state' }, state),
      h('td', { class: 'cell-amt' }, value),
    );
  });

  // Shown exactly as extracted: the currency symbol comes from the data, never assumed.
  const headline = sc.extraction.header.headline.trim() || 'not stated';
  const unknownKeys = total.status === 'pending' ? total.unknownKeys : [];
  const x = unknownKeys.length;

  // The figure solidifies once, when the last unknown has just been answered.
  const solidify = totalPhase(sc.wasPending, total.status !== 'complete') === 'solidify' && !reducedMotion();
  const justCompleted = totalPhase(sc.wasPending, total.status !== 'complete') === 'solidify';
  sc.wasPending = total.status !== 'complete';
  if (justCompleted) cue('chord');
  syncHum();
  if (total.status === 'complete' && !sc.revealed) {
    sc.revealed = true;
    announce(`Every ghost is answered. Your true solo total is ${formatINR(total.totalPaise)}.`);
    pushAlert('green', 'True total ready', formatINR(total.totalPaise));
  } else if (total.status !== 'complete') {
    sc.revealed = false;
  }

  const budget = budgetSentence(budgetCheck(total, prefs.budgetPaise));
  const foot =
    total.status === 'complete'
      ? h('td', { class: `val ready${solidify ? ' solidify' : ''}` }, formatINR(total.totalPaise))
      : h('td', { class: 'val pend ghostly' }, `Pending · ${x} unknown`);

  const quoted = sc.extraction.pricedLines.map((p) => h('li', {}, `${p.label.replace(/\s*:\s*$/, '')}: ${p.amountAsWritten}`));
  const tcsNote =
    total.status === 'complete' && total.tcs !== null && total.tcs > 0
      ? `Includes TCS of ${formatINR(total.tcs)}. This is recoverable when you file your income tax return.`
      : 'TCS is shown on its own line. It is recoverable when you file your income tax return.';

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
    h('p', { class: 'quote-says' }, 'Quote says ', h('strong', {}, headline), `, priced for ${sc.session.sharedFor} sharing`),
    h(
      'div',
      { class: 'card static' },
      h(
        'table',
        { class: 'ledger-table' },
        h('caption', { class: 'sr-only' }, 'True total, one row per cost'),
        h(
          'colgroup',
          {},
          h('col', { class: 'c-comp' }),
          h('col', { class: 'c-state' }),
          h('col', { class: 'c-amt' }),
        ),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Component'), h('th', { scope: 'col', class: 'cell-state' }, 'State'), h('th', { scope: 'col', class: 'cell-amt' }, 'Amount'))),
        h('tbody', {}, ...rows),
        h('tfoot', {}, h('tr', {}, h('td', { colspan: '2' }, 'True solo total'), foot)),
      ),
      budget ? h('p', { class: `budget b-${budget.tone}`, role: 'status' }, budget.text) : null,
      total.status === 'complete'
        ? h('p', { class: 'fine' }, 'Every part has a confirmed amount or is confirmed as included.')
        : h(
            'div',
            {},
            h('p', { class: 'fine' }, pendingNote(sc.session.ghosts.length, x)),
            h(
              'ul',
              { class: 'chips' },
              ...unknownKeys.map((k) =>
                h(
                  'li',
                  {},
                  h(
                    'button',
                    { type: 'button', class: 'cchip', onclick: (e: Event) => openComponent(k, e.currentTarget as HTMLElement) },
                    ghostIcon(),
                    componentLabel(k).replace(/ \(.*\)/, ''),
                  ),
                ),
              ),
            ),
          ),
    ),
    h('div', { class: 'card static' }, h('p', { class: 'tcs' }, tcsNote)),
    h('div', { class: 'card static' }, manual),
    h(
      'div',
      { class: 'card static' },
      h(
        'details',
        {},
        h('summary', {}, `What the quote says (priced for ${sc.session.sharedFor} sharing, not your price)`),
        h('ul', { class: 'quoted' }, ...quoted),
      ),
    ),
  );
  for (const [el, paise, delay] of counts) {
    if (delay > 0) window.setTimeout(() => countUp(el, paise), delay);
    else countUp(el, paise);
  }
}

// ── Ghost queue (left rail) ───────────────────────────────────────────────────

function renderIndex(): void {
  if (!scan) return;
  const sc = scan;
  const panel = document.getElementById('index-panel') as HTMLElement;
  const groups = GROUPS.map((grp2, gi) => {
    // "Your trip" puts the ghosts that matter for you first inside each group. None is hidden.
    const gs = rankGhosts(sc.session.ghosts.filter((g) => groupOf(g.category) === grp2.id), prefs);
    if (gs.length === 0) return null;
    return h(
      'div',
      { class: `q-group grp-${grp2.id}` },
      h('h3', { id: `ix-${grp2.id}` }, h('span', { class: 'dot' }), h('span', { class: 'sec-no', 'aria-hidden': 'true' }, `${String(gi + 1).padStart(2, '0')} / `), grp2.title, h('span', { class: 'n' }, String(gs.length))),
      h(
        'ul',
        { class: 'q-list', 'aria-labelledby': `ix-${grp2.id}` },
        ...gs.map((g) => {
          const text = g.sourceText.length > 56 ? g.sourceText.slice(0, 56).trimEnd() + '…' : g.sourceText;
          const answered = g.status !== 'open';
          const matters = matchedPreferences(g, prefs);
          return h(
            'li',
            {},
            h(
              'button',
              {
                type: 'button',
                class: `ix ${grp(g)}${answered ? ' is-answered' : ''}${sc.selected === g.id ? ' is-selected' : ''}${sc.summoned.has(g.id) ? '' : ' pre'}`,
                'data-ghost': g.id,
                ...(sc.selected === g.id ? { 'aria-current': 'true' } : {}),
                onclick: (e: Event) => {
                  focusMarker(g.id);
                  select(g.id, e.currentTarget as HTMLElement);
                },
              },
              h('span', { class: 'dot', style: answered ? '--c: var(--green)' : '' }, ghostIcon(14)),
              h('span', { class: 'ix-title' }, ghostLabel(g)),
              h('span', { class: `st ${answered ? 'p-green' : g.unclear ? 'p-amber' : ''}` }, answered ? 'Answered' : g.unclear ? 'Unclear' : 'Open'),
              h('span', { class: 'ix-src' }, `“${text}”`),
              answered ? h('span', { class: 'ix-banished' }, 'Banished') : null,
              g.sources.length > 1 ? h('span', { class: 'ix-more' }, `${g.sources.length} places in the quote`) : null,
              matters.length > 0
                ? h('span', { class: 'ix-matters', title: matters.map((k) => PREF_LABEL[k]).join(', ') }, 'Matters for you')
                : null,
            ),
          );
        }),
      ),
    );
  });
  fill(
    panel,
    h('h2', { id: 'index-h' }, 'Ghost queue'),
    sc.session.ghosts.length > 0 && openGhosts(sc.session).length === 0 ? h('p', { class: 'world-line', role: 'status' }, WORLD_LINES.atPeace) : null,
    sc.session.ghosts.length === 0
      ? h(
          'p',
          { class: 'no-ghosts', role: 'status' },
          emptyGhost(),
          NO_GHOSTS_TEXT + '. ',
          'The ledger shows only the amounts the quote states, and the total stays pending if any part is missing.',
        )
      : h('div', { class: 'q-groups' }, ...groups),
  );
  panel.onkeydown = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...panel.querySelectorAll<HTMLElement>('button.ix:not(.pre)')];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    rows[Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };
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
  fill(
    panel,
    h(
      'div',
      { class: 'card static' },
      h('h2', { id: 'ask-h', tabindex: '-1' }, 'Ask the agency'),
      msg
        ? messageBox(msg, 'ask-text')
        : h(
            'p',
            { class: 'empty-ask' },
            emptyGhost(),
            scan.session.ghosts.length === 0 ? 'Nothing to ask. No ghosts were found in this quote.' : 'Nothing left to ask. No open ghosts affect the price.',
          ),
    ),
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
  const drift = e.mark === 'moved' ? driftDirection(e.fromDay, e.toDay) : 'none';
  const vanished = e.mark === 'vanished';
  return h(
    'li',
    // A vanished line is faded like a spirit. Hover or keyboard focus brings it back to full clarity.
    { class: `item m-${e.mark}`, ...(vanished ? { tabindex: '0' } : {}) },
    e.mark === 'same' ? h('span', { class: 'sr-only' }, 'Unchanged: ') : h('span', { class: `tag t-${e.mark}` }, MARK_LABEL[e.mark]),
    vanished ? h('span', { class: 'spirit', 'aria-hidden': 'true' }, ghostIcon(14)) : null,
    h('span', { class: 'txt' }, ...body),
    drift !== 'none' ? h('span', { class: `drift ${drift}`, 'aria-hidden': 'true' }) : null,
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

const BASIS_WORDS = { 'per-person': ' per person', 'per-couple': ' for the couple', total: ' in total', unknown: '' } as const;

function renderSeance(): void {
  leaveLanding();
  scan = null;
  sound.stopHum();
  stageObserver?.disconnect();
  const s: Seance = buildSeance(SAMPLES.a.data as unknown as QuoteIn, SAMPLES.b.data as unknown as QuoteIn);
  const sessionB = newSession(SAMPLES.b.data);

  const askHost = h('div', { id: 'ask-panel', tabindex: '-1' });
  const status = h('p', { class: 'fine', role: 'status' });
  let drawerOpener: HTMLElement | null = null;
  const drawer = h(
    'aside',
    { class: 'drawer', id: 'drawer', 'aria-labelledby': 'drawer-h', hidden: true },
    h(
      'div',
      { class: 'rp-head' },
      h('p', { class: 'rp-label', id: 'drawer-h' }, 'Message'),
      h('button', { class: 'btn small ghosty', type: 'button', onclick: () => closeDrawer() }, 'Close'),
    ),
    h('div', { class: 'rp-body' }, askHost),
  );
  const paintAsk = (): void => {
    const msg = buildAskMessage(sessionB, seanceAsks);
    fill(
      askHost,
      h(
        'div',
        { class: 'card static' },
        h('h2', { id: 'ask-h', tabindex: '-1' }, 'Ask the agency'),
        seanceAsks.length === 0
          ? h('p', {}, 'Use “Ask about this” to draft a question about what vanished or moved.')
          : msg
            ? messageBox(msg, 'ask-text')
            : null,
      ),
    );
  };
  paintAsk();
  const openDrawer = (from: HTMLElement | null): void => {
    drawerOpener = from;
    drawer.hidden = false;
    (document.getElementById('ask-h') as HTMLElement | null)?.focus();
  };
  const closeDrawer = (): void => {
    drawer.hidden = true;
    drawerOpener?.focus();
  };
  drawer.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
  });

  const askNow = (e: Event): void => {
    seanceAsks = [...s.questions];
    paintAsk();
    status.textContent = `Added ${seanceAsks.length} question${seanceAsks.length === 1 ? '' : 's'} to your message to the agency.`;
    announce(status.textContent);
    openDrawer(e.currentTarget as HTMLElement);
  };

  const note =
    s.warnings.length > 0
      ? s.warnings.join(' ')
      : s.differencePaise === null
        ? 'One of the quotes has no readable headline price, so no saving is shown.'
        : 'Both quotes are priced per person for two adults sharing. This is the gap between the two headline prices. It is not your solo price, which stays unknown until the agency confirms it.';

  const countMark = (side: 'a' | 'b', mark: TimelineEntry['mark']): number =>
    s.timeline.reduce((n, d) => n + d[side].filter((e) => e.mark === mark).length, 0);
  const stat = (tone: string, n: string, label: string): HTMLElement =>
    h('li', { class: `stat s-${tone}` }, h('div', { class: 'stat-n' }, n), h('div', { class: 'stat-l' }, label));
  // The first words of the headline get the display face; the text itself is unchanged.
  const headHead = s.summary.headline.split(' ').slice(0, 3).join(' ');
  const headRest = s.summary.headline.slice(headHead.length);
  const gap = s.likeForLike && s.differencePaise !== null && s.differencePaise !== 0 ? s.differencePaise : null;
  const changed = countMark('b', 'changed');
  const stats = [
    gap !== null
      ? stat(gap > 0 ? 'green' : 'red', formatINR(Math.abs(gap)), `${gap > 0 ? 'cheaper' : 'dearer'}${BASIS_WORDS[s.basis]} in Quote B`)
      : null,
    stat('red', String(countMark('a', 'vanished')), 'vanished'),
    stat('amber', String(countMark('b', 'moved')), 'moved'),
    stat('green', String(countMark('b', 'added')), 'new'),
    changed > 0 ? stat('teal', String(changed), 'changed') : null,
  ];

  fill(
    app,
    h(
      'div',
      { class: 'seance-page' },
      h(
        'header',
        { class: 'topbar' },
        wordmark((e) => {
          e.preventDefault();
          goHome();
        }),
        crumbs('Séance · Quote A vs Quote B'),
        h(
          'div',
          { class: 'tb-actions' },
          toolToggles(),
          h('a', { class: 'btn', href: '#scan=a' }, 'Quote A'),
          h('a', { class: 'btn', href: '#scan=b' }, 'Quote B'),
          h('button', { class: 'btn primary', type: 'button', onclick: (e: Event) => openDrawer(e.currentTarget as HTMLElement) }, 'Draft message'),
        ),
      ),
      h(
        'div',
        { class: 'seance' },
        h('h1', { id: 'seance-h', class: 'flicker-in', tabindex: '-1' }, h('span', { class: 'spooky' }, headHead), headRest),
        h('p', { class: 'lede', role: s.warnings.length > 0 ? 'status' : null }, note),
        countMark('a', 'vanished') === 0 ? h('p', { class: 'world-line', role: 'status' }, WORLD_LINES.noChanges) : null,
        h('ul', { class: 'stats', style: 'list-style:none;margin:0;padding:0', 'aria-label': 'Summary' }, ...stats),
        h(
          'section',
          { class: 'card static summary', 'aria-labelledby': 'sum-h' },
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
          h('div', { class: 'day-grid-head', 'aria-hidden': 'true' }, h('span', {}, 'Day'), h('span', {}, 'Quote A'), h('span', {}, 'Quote B')),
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
      ),
      drawer,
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

// ── Boot ──────────────────────────────────────────────────────────────────────

applySettings();
void route();

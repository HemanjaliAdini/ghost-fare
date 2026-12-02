/**
 * Landing page sections (presentation only). Reuses the existing upload flow,
 * sample strip painter, séance diff and session model; nothing here computes money.
 */
import { formatINR } from '@ghost-fare/engine';
import quoteA from '@fixtures/quote-a.json';
import quoteB from '@fixtures/quote-b.json';
import { h, ghostIcon, wordmark, type Child } from './dom.js';
import { buildSeance, type QuoteIn } from './seance.js';
import { newSession, type Extraction } from './model.js';
import { reducedMotion } from './motion.js';
import { startHero } from './hero.js';
import { storyLineState, activeStep, sectionProgress } from './story.js';


const REPO = 'https://github.com/HemanjaliAdini/ghost-fare';
const DEVPOST = 'https://devpost.com/software/ghost-fare';
const NAV_SCROLL_PX = 40;

export interface LandingDeps {
  /** Runs the existing upload flow for a chosen or dropped file. */
  upload: (file: File, status: HTMLElement) => void;
  /** Paints the redacted Quote A strip (existing helper) into the given figure. */
  paintStrip: (host: HTMLElement) => Promise<void>;
}

export interface Landing {
  top: Node[];
  main: Node[];
  bottom: Node[];
  /** Stops the canvas loop and removes every listener. */
  cleanup: () => void;
}

const STORY = [
  'The quote said: No hidden costs.',
  'It had a car to the bullet train. No ticket.',
  'A price for two. None for one.',
  'The cheaper version quietly dropped the car.',
  'Ghost Fare finds what the quote left out.',
];

const scrollBehavior = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth');

/** Anchors scroll without touching the URL hash, because the hash is the router. */
function anchor(id: string, label: string, cls: string): HTMLAnchorElement {
  return h(
    'a',
    {
      class: cls,
      href: `#${id}`,
      onclick: (e: Event) => {
        e.preventDefault();
        const el = document.getElementById(id);
        el?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
        if (el) el.focus({ preventScroll: true });
      },
    },
    label,
  );
}

const ext = (href: string, label: string, cls = ''): HTMLAnchorElement =>
  h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, label);

const label = (text: string, id?: string): HTMLElement => h('p', { class: 'label', id }, text);

export function buildLanding(deps: LandingDeps, message?: string): Landing {
  const cleanups: Array<() => void> = [];

  // ── Nav ──
  const nav = h(
    'header',
    { class: 'site-nav' },
    h(
      'nav',
      { class: 'nav-inner', 'aria-label': 'Main' },
      wordmark((e) => {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: scrollBehavior() });
      }),
      h(
        'div',
        { class: 'nav-links' },
        anchor('how', 'How it works', 'nav-link'),
        h('a', { class: 'nav-link', href: '#seance' }, 'Séance'),
        anchor('kiro', 'Built with Kiro', 'nav-link'),
        ext(REPO, 'GitHub', 'nav-link'),
      ),
      h('a', { class: 'btn pill small', href: '#scan=a' }, 'Try a real quote'),
    ),
  );

  // ── Hero ──
  const canvas = h('canvas', { class: 'hero-canvas', 'aria-hidden': 'true' });
  const hero = h(
    'section',
    { class: 'hero', 'aria-labelledby': 'hero-h' },
    h('div', { class: 'hero-fog', 'aria-hidden': 'true' }),
    canvas,
    h(
      'div',
      { class: 'hero-copy' },
      h('p', { class: 'pill-eyebrow' }, 'Kiroween 2026 · built with Kiro'),
      h('h1', { id: 'hero-h' }, 'What will your trip ', h('em', { class: 'really' }, 'really'), ' cost?'),
      h('p', { class: 'subtitle' }, 'Upload a travel quote. Every cost the agency didn’t price rises as a ghost.'),
      message ? h('p', { class: 'notice', role: 'status' }, message) : null,
      h(
        'div',
        { class: 'pill-row' },
        h('a', { class: 'btn pill primary', href: '#scan=a' }, 'See it on a real quote →'),
        anchor('upload', 'Upload yours', 'btn pill'),
      ),
    ),
  );

  // ── Story ──
  const lines = STORY.map((t) => h('p', { class: 'story-line' }, t));
  const story = h(
    'section',
    { class: 'story', 'aria-label': 'What a quote can leave out' },
    h('div', { class: 'wrap' }, ...lines),
  );

  // ── How it works ──
  const seance = buildSeance(quoteA as unknown as QuoteIn, quoteB as unknown as QuoteIn);
  const vanished = seance.timeline
    .flatMap((d) => d.a.filter((e) => e.mark === 'vanished').map((e) => ({ day: d.day, text: e.text })))
    .at(0);
  const session = newSession(quoteA as unknown as Extraction);

  const strip = h('figure', { class: 'strip', hidden: true });
  void deps.paintStrip(strip);

  const ledgerLines = session.components.slice(0, 4).map((c) =>
    h(
      'li',
      {},
      h('span', {}, c.label),
      h(
        'span',
        { class: `v ${c.state.kind}` },
        c.state.kind === 'amount' ? formatINR(c.state.paise) : c.state.kind === 'included' ? 'Included' : 'Not priced yet',
      ),
    ),
  );

  const panes: HTMLElement[] = [
    h('div', { class: 'pane' }, strip),
    h(
      'div',
      { class: 'pane pane-seance' },
      label('Quote Séance'),
      h('p', { class: 'pane-headline' }, seance.summary.headline),
      vanished
        ? h('p', { class: 'vanish-line' }, h('span', { class: 'tag-vanished' }, 'Vanished'), h('span', {}, `Day ${vanished.day}: ${vanished.text}`))
        : null,
    ),
    h(
      'div',
      { class: 'pane pane-ledger' },
      label('True total ledger'),
      h('ul', { class: 'mini-ledger' }, ...ledgerLines),
      h(
        'div',
        { class: 'stamps' },
        h('span', { class: 'stamp-a' }, 'Pending'),
        h('span', { class: 'stamp-arrow', 'aria-hidden': 'true' }, '→'),
        h('span', { class: 'stamp-b' }, 'True total'),
      ),
      h('p', { class: 'fine' }, 'Every ghost answered, and the total appears. Until then it stays pending, never zero.'),
    ),
  ];
  const steps = [
    { n: '01', t: 'Ghost Scan', d: 'Open a quote and ghosts rise from the exact wording that hides a cost.', href: '#scan=a', open: 'Open Quote A' },
    { n: '02', t: 'Quote Séance', d: 'Compare two versions and see what vanished when the price dropped.', href: '#seance', open: 'Hold a séance' },
    { n: '03', t: 'Ask & Banish', d: 'Send one question. Enter the reply and each ghost is banished until the true total appears.', href: '#scan=a', open: 'Try it on Quote A' },
  ];
  const items = steps.map((s, i) => {
    const btn = h(
      'button',
      {
        class: 'how-btn',
        type: 'button',
        'aria-pressed': i === 0 ? 'true' : 'false',
        onclick: () => setActive(i),
      },
      h('span', { class: 'how-num' }, s.n),
      h('span', { class: 'how-title' }, s.t),
    );
    return h(
      'li',
      { class: `how-item${i === 0 ? ' active' : ''}` },
      btn,
      h('p', { class: 'how-desc' }, s.d),
      h('a', { class: 'how-open', href: s.href }, `${s.open} →`),
    );
  });
  let active = 0;
  function setActive(i: number): void {
    if (i === active) return;
    active = i;
    items.forEach((li, k) => {
      li.classList.toggle('active', k === i);
      li.querySelector('.how-btn')?.setAttribute('aria-pressed', k === i ? 'true' : 'false');
    });
    panes.forEach((p, k) => p.toggleAttribute('hidden', k !== i));
  }
  panes.forEach((p, k) => p.toggleAttribute('hidden', k !== 0));

  const how = h(
    'section',
    { class: 'how', id: 'how', tabindex: '-1', 'aria-labelledby': 'how-h' },
    h(
      'div',
      { class: 'how-sticky' },
      h(
        'div',
        { class: 'wrap how-grid' },
        h('div', { class: 'how-left' }, label('How it works'), h('h2', { id: 'how-h' }, 'How Ghost Fare reads a quote'), h('ol', { class: 'how-list' }, ...items)),
        h('div', { class: 'preview-frame', role: 'group', 'aria-label': 'Preview of the selected step' }, ...panes),
      ),
    ),
  );

  // ── Samples ──
  const tile = (href: string, top: string, sub: string): HTMLElement =>
    h('a', { class: 'tile', href }, h('span', { class: 'label' }, top), h('span', { class: 'tile-sub' }, sub), h('span', { class: 'tile-go', 'aria-hidden': 'true' }, '→'));
  const samples = h(
    'section',
    { class: 'samples', 'aria-labelledby': 'samples-h' },
    h(
      'div',
      { class: 'wrap' },
      label('Real quotes, anonymised', 'samples-h'),
      h(
        'div',
        { class: 'tiles' },
        tile('#scan=a', 'Quote A', '6 nights'),
        tile('#scan=b', 'Quote B', '6 nights, cheaper'),
        tile('#scan=c', 'Quote C', '8 nights'),
        tile('#seance', 'Hold a séance', 'A vs B'),
      ),
      h('p', { class: 'fine' }, 'Samples load saved results and make no API calls.'),
    ),
  );

  // ── Upload ──
  const status = h('p', { class: 'status', role: 'status', id: 'upload-status' });
  const input = h('input', {
    class: 'file-input',
    type: 'file',
    id: 'file',
    accept: 'application/pdf,image/*',
    'aria-describedby': 'upload-status',
    onchange: (e: Event) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) deps.upload(f, status);
    },
  });
  const drop = h(
    'label',
    {
      class: 'drop',
      for: 'file',
      ondragenter: (e: Event) => over(e, true),
      ondragover: (e: Event) => over(e, true),
      ondragleave: (e: Event) => over(e, false),
      ondrop: (e: Event) => {
        over(e, false);
        const f = (e as DragEvent).dataTransfer?.files?.[0];
        if (f) deps.upload(f, status);
      },
    },
    ghostIcon(30),
    h('span', { class: 'drop-text' }, 'Drop a PDF or image here, or ', h('span', { class: 'browse' }, 'browse')),
  );
  function over(e: Event, on: boolean): void {
    e.preventDefault();
    drop.classList.toggle('is-over', on);
  }
  const upload = h(
    'section',
    { class: 'upload', id: 'upload', tabindex: '-1', 'aria-labelledby': 'upload-h' },
    h(
      'div',
      { class: 'wrap upload-grid' },
      h(
        'div',
        { class: 'upload-copy' },
        h('h2', { id: 'upload-h', class: 'label-h' }, 'Bring your own quote'),
        h('p', {}, 'The vision model only copies out the text and amounts. Every sum is done by Ghost Fare’s own pricing engine, and nothing is stored.'),
        h('hr', { class: 'rule' }),
        h('p', { class: 'fine' }, 'Privacy: your file is read in your browser, sent once for text extraction, and never saved.'),
      ),
      h('div', { class: 'upload-card' }, input, drop, status),
    ),
  );

  // ── Built with Kiro ──
  const tests = typeof __TEST_SUMMARY__ === 'object' ? __TEST_SUMMARY__ : null;
  const golden = typeof __GOLDEN_SUMMARY__ === 'object' ? __GOLDEN_SUMMARY__ : null;
  const facts: Array<{ n: string; t: string; href: string }> = [
    ...(tests ? [{ n: String(tests.passed), t: `tests passing · ${tests.files} files`, href: `${REPO}/actions` }] : []),
    ...(golden ? [{ n: `${golden.found}/${golden.expected}`, t: 'hidden costs found', href: `${REPO}/blob/main/docs/golden-report.md` }] : []),
    { n: '3', t: 'specs', href: `${REPO}/tree/main/.kiro/specs` },
    { n: '3', t: 'hooks', href: `${REPO}/tree/main/.kiro/hooks` },
    { n: '1', t: 'MCP power', href: `${REPO}/tree/main/power/ghost-audit` },
  ];
  const kiro = h(
    'section',
    { class: 'kiro', id: 'kiro', tabindex: '-1', 'aria-labelledby': 'kiro-h' },
    h(
      'div',
      { class: 'wrap' },
      label('Built with Kiro', 'kiro-h'),
      h(
        'ul',
        { class: 'facts' },
        ...facts.map((f) =>
          h(
            'li',
            {},
            h(
              'a',
              { class: 'fact', href: f.href, target: '_blank', rel: 'noopener noreferrer' },
              h('span', { class: 'fact-n' }, f.n),
              h('span', { class: 'fact-t' }, f.t),
            ),
          ),
        ),
      ),
    ),
  );

  // ── Footer ──
  const col = (title: string, ...links: Child[]): HTMLElement =>
    h('div', { class: 'foot-col' }, h('h2', { class: 'label' }, title), h('ul', {}, ...links.map((l) => h('li', {}, l))));
  const footer = h(
    'footer',
    { class: 'site-foot' },
    h(
      'div',
      { class: 'wrap' },
      h(
        'div',
        { class: 'foot-grid' },
        col('Product', h('a', { href: '#scan=a' }, 'Ghost Scan'), h('a', { href: '#seance' }, 'Séance'), h('a', { href: '#scan=a' }, 'Ask & Banish')),
        col(
          'Proof',
          ext(`${REPO}#accuracy-on-real-quotes`, 'Accuracy table'),
          ext(`${REPO}/actions`, 'Tests'),
          ext(`${REPO}/tree/main/docs/kiro-sessions`, 'Kiro session logs'),
        ),
        col('Built with', ext('https://kiro.dev/', 'Kiro'), ext('https://modelcontextprotocol.io/', 'MCP'), ext('https://www.typescriptlang.org/', 'TypeScript')),
        col('Links', ext(REPO, 'GitHub'), ext(DEVPOST, 'Devpost (Kiroween)')),
      ),
      h('p', { class: 'foot-line' }, '© 2026 Ghost Fare · MIT'),
    ),
  );

  // ── Behaviour ──
  const still = reducedMotion();

  // The nav is transparent over the hero and turns into dark glass once the page scrolls.
  const syncNav = (): void => {
    nav.classList.toggle('is-scrolled', window.scrollY > NAV_SCROLL_PX);
  };
  syncNav();
  window.addEventListener('scroll', syncNav, { passive: true });
  cleanups.push(() => window.removeEventListener('scroll', syncNav));

  // Story lines fade from blurred and dim to sharp and bright at the viewport centre.
  if (!still) {
    let queued = false;
    const paintStory = (): void => {
      queued = false;
      const vh = window.innerHeight;
      for (const el of lines) {
        const r = el.getBoundingClientRect();
        const s = storyLineState(r.top + r.height / 2, vh);
        el.style.opacity = s.opacity.toFixed(3);
        el.style.filter = s.blur > 0.05 ? `blur(${s.blur.toFixed(2)}px)` : 'none';
      }
    };
    const onScroll = (): void => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(paintStory);
    };
    paintStory();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    cleanups.push(() => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    });
  }

  // On desktop the active step follows the scroll through the tall how-it-works section.
  const wide = typeof matchMedia === 'function' ? matchMedia('(min-width: 900px)') : null;
  if (wide) {
    let queued = false;
    const follow = (): void => {
      queued = false;
      if (!wide.matches) return;
      const r = how.getBoundingClientRect();
      setActive(activeStep(sectionProgress(r.top, r.height, window.innerHeight), steps.length));
    };
    const onScroll = (): void => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(follow);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    cleanups.push(() => window.removeEventListener('scroll', onScroll));
  }

  // The canvas needs a laid-out host, so start it after the nodes are in the document.
  let disposed = false;
  const startCanvas = (): void => {
    if (!disposed) cleanups.push(startHero(canvas, hero));
  };
  requestAnimationFrame(() => (hero.isConnected ? startCanvas() : requestAnimationFrame(startCanvas)));

  return {
    top: [nav],
    main: [hero, story, how, samples, upload, kiro],
    bottom: [footer],
    cleanup: () => {
      disposed = true;
      while (cleanups.length) cleanups.pop()?.();
    },
  };
}

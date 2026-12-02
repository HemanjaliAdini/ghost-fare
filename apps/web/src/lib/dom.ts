/** Tiny DOM helper. Text is always added as text nodes, never as HTML. */

export type Child = Node | string | null | false | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, unknown> = {},
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'value') (el as unknown as HTMLInputElement).value = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids) {
    if (kid === null || kid === false || kid === undefined) continue;
    el.append(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  }
  return el;
}

/** Replace all children, skipping empty values. */
export function fill(el: Element, ...kids: Child[]): void {
  el.replaceChildren();
  add(el, ...kids);
}

/** Append children, skipping empty values. */
export function add(el: Element, ...kids: Child[]): void {
  for (const kid of kids) {
    if (kid === null || kid === false || kid === undefined) continue;
    el.append(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Small ghost glyph. Decorative: every ghost also has a text label. */
export function ghostIcon(size = 14): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'gicon');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M12 2C7.6 2 4 5.5 4 9.8V22l2.7-2 2.6 2 2.7-2 2.7 2 2.6-2 2.7 2V9.8C20 5.5 16.4 2 12 2zm-3 9a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm6 0a1.5 1.5 0 110-3 1.5 1.5 0 010 3z');
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

/** A larger ghost that floats gently above an empty-state message. Decorative: aria-hidden. */
export function emptyGhost(): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = 'float-ghost';
  el.setAttribute('aria-hidden', 'true');
  el.append(ghostIcon(28));
  return el;
}

/** "GHOST FARE" wordmark with a tiny ghost mark. Shared by the landing nav and the app bar. */
export function wordmark(onclick?: (e: Event) => void): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'wordmark';
  a.href = '#';
  a.setAttribute('aria-label', 'Ghost Fare, home');
  a.append(ghostIcon(15));
  const t = document.createElement('span');
  t.textContent = 'Ghost Fare';
  a.append(t);
  if (onclick) a.addEventListener('click', onclick);
  return a;
}

const svgEl = (tag: string, attrs: Record<string, string>): SVGElement => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

/** Large decorative sheet ghost for the landing hero. Purely visual: aria-hidden. */
export function ghostArt(): SVGElement {
  const svg = svgEl('svg', { viewBox: '0 0 120 150', class: 'ghost-art', 'aria-hidden': 'true', focusable: 'false' });
  const defs = svgEl('defs', {});
  const grad = svgEl('linearGradient', { id: 'ga-body', x1: '0', y1: '0', x2: '0', y2: '1' });
  grad.append(svgEl('stop', { offset: '0', 'stop-color': '#e9fffa' }), svgEl('stop', { offset: '1', 'stop-color': '#9ff5e6' }));
  defs.append(grad);
  svg.append(
    defs,
    svgEl('path', {
      d: 'M60 8C32 8 14 30 14 58v84l15-12 15 12 16-12 16 12 15-12 15 12V58C106 30 88 8 60 8z',
      fill: 'url(#ga-body)',
    }),
    svgEl('ellipse', { cx: '44', cy: '58', rx: '7', ry: '10', fill: '#0a0d12' }),
    svgEl('ellipse', { cx: '76', cy: '58', rx: '7', ry: '10', fill: '#0a0d12' }),
    svgEl('ellipse', { cx: '60', cy: '84', rx: '6', ry: '8', fill: '#0a0d12' }),
    svgEl('ellipse', { cx: '30', cy: '76', rx: '6', ry: '3.5', fill: '#5ef0d6', opacity: '.35' }),
    svgEl('ellipse', { cx: '90', cy: '76', rx: '6', ry: '3.5', fill: '#5ef0d6', opacity: '.35' }),
  );
  return svg;
}

/** Tiny line icons for the landing index cards. Decorative: aria-hidden. */
export function deskIcon(kind: 'magnifier' | 'candle' | 'quill', size = 28): SVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 32 32', width: String(size), height: String(size), class: 'desk-icon', 'aria-hidden': 'true', focusable: 'false',
    fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  });
  const paths: Record<typeof kind, string[]> = {
    magnifier: ['M13.5 5a8.5 8.5 0 100 17 8.5 8.5 0 000-17z', 'M19.8 19.8L27 27', 'M9.5 12a4.5 4.5 0 013-3.6'],
    candle: ['M11 15h10v13H11z', 'M16 15v-2', 'M16 4c3 3.2 3.6 5.4 0 8.6-3.6-3.2-3-5.4 0-8.6z', 'M8 28h16'],
    quill: ['M26 4C16 5 9 11 8 21l-3 6 6-3c10-1 16-8 15-20z', 'M8 21l9-9', 'M12 18h6'],
  };
  for (const d of paths[kind]) svg.append(svgEl('path', { d }));
  return svg;
}

/** Small speaker for the Sound toggle. Decorative: the button has a text label. */
export function speakerIcon(size = 14): SVGElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24', width: String(size), height: String(size), class: 'tool-icon', 'aria-hidden': 'true', focusable: 'false',
    fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  });
  svg.append(svgEl('path', { d: 'M4 9v6h4l5 4V5L8 9H4z' }), svgEl('path', { d: 'M16.5 8.5a5 5 0 010 7' }), svgEl('path', { d: 'M19 6a8.5 8.5 0 010 12' }));
  return svg;
}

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

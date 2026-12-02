/**
 * Pure helpers for the landing hero: the ghost silhouette, sampling points
 * from it, a device-based particle cap and one physics step. No DOM here.
 *
 * Coordinates: the silhouette lives in a unit box (u, v in [0,1]) that maps to
 * the 120 x 150 viewBox used by the small `ghostArt` icon (width/height = 0.8).
 */

export const GHOST_ASPECT = 120 / 150;

/** Hem: four round scallops across the bottom, bulging downward (notches at the joins). */
const HEM_LEFT = 14;
const HEM_RIGHT = 106;
const SCALLOPS = 4;
const SCALLOP_W = (HEM_RIGHT - HEM_LEFT) / SCALLOPS;
const HEM_TOP = 128;
const HEM_DEPTH = 14;

function hemY(x: number): number {
  if (x < HEM_LEFT || x > HEM_RIGHT) return -Infinity;
  const i = Math.min(SCALLOPS - 1, Math.floor((x - HEM_LEFT) / SCALLOP_W));
  const t = (x - (HEM_LEFT + (i + 0.5) * SCALLOP_W)) / (SCALLOP_W / 2);
  return HEM_TOP + HEM_DEPTH * Math.sqrt(Math.max(0, 1 - t * t));
}

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

/** True when the unit-box point is on the ghost's body (eyes and mouth are holes). */
export function insideGhost(u: number, v: number): boolean {
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return false;
  const x = u * 120;
  const y = v * 150;
  // Round head (dome) above y = 58, straight sides and a scalloped hem below.
  const body = y <= 58 ? inEllipse(x, y, 60, 58, 46, 50) : x >= HEM_LEFT && x <= HEM_RIGHT && y <= hemY(x);
  if (!body) return false;
  // Two clear oval eyes and a small mouth.
  if (inEllipse(x, y, 44, 60, 8, 12) || inEllipse(x, y, 76, 60, 8, 12) || inEllipse(x, y, 60, 88, 5.5, 7)) return false;
  return true;
}

/** True for body points within about 4 viewBox units of the outline or of an eye or mouth hole. */
export function nearEdge(u: number, v: number): boolean {
  if (!insideGhost(u, v)) return false;
  const du = 4 / 120;
  const dv = 4 / 150;
  return (
    !insideGhost(u - du, v) || !insideGhost(u + du, v) || !insideGhost(u, v - dv) || !insideGhost(u, v + dv) ||
    !insideGhost(u - du * 0.7, v - dv * 0.7) || !insideGhost(u + du * 0.7, v - dv * 0.7) ||
    !insideGhost(u - du * 0.7, v + dv * 0.7) || !insideGhost(u + du * 0.7, v + dv * 0.7)
  );
}

/** Small seeded PRNG so a given seed always yields the same ghost. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface UnitPoint {
  u: number;
  v: number;
}

/**
 * Sample up to `count` points inside a mask by rejection sampling.
 * Attempts are bounded, so an empty mask returns [] instead of looping.
 */
export function sampleMask(inside: (u: number, v: number) => boolean, count: number, seed = 1): UnitPoint[] {
  const out: UnitPoint[] = [];
  if (!(count > 0)) return out;
  const rand = mulberry32(seed);
  const maxAttempts = Math.ceil(count) * 40;
  for (let i = 0; i < maxAttempts && out.length < Math.floor(count); i++) {
    const u = rand();
    const v = rand();
    if (inside(u, v)) out.push({ u, v });
  }
  return out;
}

/** Most particles to draw: about 900 on phones, 2500 elsewhere. */
export const PARTICLES_MOBILE = 900;
export const PARTICLES_DESKTOP = 2500;
export const MOBILE_MAX_WIDTH = 768;

export function particleCap(viewportWidth: number): number {
  return viewportWidth < MOBILE_MAX_WIDTH ? PARTICLES_MOBILE : PARTICLES_DESKTOP;
}

export interface Particle {
  /** Home position in canvas CSS pixels. */
  hx: number;
  hy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Drift phase, radians. */
  ph: number;
  /** Size in CSS pixels. */
  s: number;
  /** 0, 1 or 2: brightness bucket used by the renderer. */
  b: 0 | 1 | 2;
}

export interface Pointer {
  x: number;
  y: number;
  active: boolean;
}

export const POINTER_RADIUS = 90;
const SPRING = 38;
const DAMPING = 5.5;
const PUSH = 2600;
const DRIFT = 2.2;

/**
 * Advance one particle by `dt` seconds (clamped). It is pulled toward its home
 * point, drifts slowly, and is pushed away from an active pointer. Mutates `p`.
 */
export function stepParticle(p: Particle, pointer: Pointer, time: number, dtIn: number): void {
  const dt = Math.min(Math.max(dtIn, 0), 0.05);
  const tx = p.hx + Math.sin(time * 0.6 + p.ph) * DRIFT;
  const ty = p.hy + Math.cos(time * 0.5 + p.ph * 1.3) * DRIFT;
  let ax = (tx - p.x) * SPRING - p.vx * DAMPING;
  let ay = (ty - p.y) * SPRING - p.vy * DAMPING;
  if (pointer.active) {
    const dx = p.x - pointer.x;
    const dy = p.y - pointer.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < POINTER_RADIUS * POINTER_RADIUS && d2 > 0.01) {
      const d = Math.sqrt(d2);
      const f = (1 - d / POINTER_RADIUS) * PUSH;
      ax += (dx / d) * f;
      ay += (dy / d) * f;
    }
  }
  p.vx += ax * dt;
  p.vy += ay * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

/** Share of the particles placed on the outline (and around eyes and mouth) so the shape reads. */
export const EDGE_SHARE = 0.3;

/** Build particles for a ghost drawn in the box (left, top, width, height). */
export function buildParticles(
  box: { left: number; top: number; width: number; height: number },
  count: number,
  seed = 7,
): Particle[] {
  const rand = mulberry32(seed + 101);
  const total = Math.max(0, Math.floor(count));
  const edgeCount = Math.floor(total * EDGE_SHARE);
  const edge = sampleMask(nearEdge, edgeCount, seed + 1).map((pt) => ({ ...pt, edge: true }));
  const body = sampleMask(insideGhost, total - edge.length, seed).map((pt) => ({ ...pt, edge: false }));
  return [...edge, ...body].map(({ u, v, edge: onEdge }) => {
    const hx = box.left + u * box.width;
    const hy = box.top + v * box.height;
    const r = rand();
    return {
      hx,
      hy,
      x: hx,
      y: hy,
      vx: 0,
      vy: 0,
      ph: rand() * Math.PI * 2,
      // Outline particles are brighter and a touch larger than the interior.
      s: onEdge ? (r < 0.35 ? 2.2 : 1.6) : r < 0.08 ? 2 : r < 0.5 ? 1.5 : 1.1,
      b: onEdge ? 2 : r < 0.06 ? 2 : r < 0.55 ? 1 : 0,
    };
  });
}

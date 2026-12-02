import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  insideGhost,
  nearEdge,
  sampleMask,
  particleCap,
  stepParticle,
  buildParticles,
  mulberry32,
  PARTICLES_DESKTOP,
  PARTICLES_MOBILE,
  POINTER_RADIUS,
  type Particle,
} from '../src/lib/particles.js';

describe('insideGhost', () => {
  it('contains the body and excludes the corners and outside the box', () => {
    expect(insideGhost(0.5, 0.3)).toBe(true);
    expect(insideGhost(0.5, 0.7)).toBe(true);
    expect(insideGhost(0.02, 0.02)).toBe(false);
    expect(insideGhost(0.98, 0.1)).toBe(false);
    expect(insideGhost(-0.1, 0.5)).toBe(false);
    expect(insideGhost(0.5, 1.2)).toBe(false);
    expect(insideGhost(Number.NaN, 0.5)).toBe(false);
  });
  it('leaves holes for the eyes and mouth', () => {
    expect(insideGhost(44 / 120, 58 / 150)).toBe(false);
    expect(insideGhost(76 / 120, 58 / 150)).toBe(false);
    expect(insideGhost(60 / 120, 84 / 150)).toBe(false);
  });
  it('has a scalloped hem: four rounded teeth with a notch between each', () => {
    expect(insideGhost(60 / 120, 136 / 150)).toBe(false); // notch between the middle scallops
    expect(insideGhost(37 / 120, 136 / 150)).toBe(false);
    expect(insideGhost(83 / 120, 136 / 150)).toBe(false);
    for (const cx of [25.5, 48.5, 71.5, 94.5]) expect(insideGhost(cx / 120, 138 / 150)).toBe(true); // scallop centres
  });
  it('has a rounded head: the top corners are empty, the crown is filled', () => {
    expect(insideGhost(0.5, 12 / 150)).toBe(true);
    expect(insideGhost(20 / 120, 20 / 150)).toBe(false);
  });
  it('nearEdge marks the rim, not the middle of the body', () => {
    expect(nearEdge(0.5, 0.42)).toBe(false);
    expect(nearEdge(0.5, 10 / 150)).toBe(true);
    expect(nearEdge(52.5 / 120, 60 / 150)).toBe(true); // just beside an eye hole
  });
});

describe('sampleMask', () => {
  it('returns the requested number of ghost points, all inside the mask', () => {
    const pts = sampleMask(insideGhost, 500, 3);
    expect(pts).toHaveLength(500);
    expect(pts.every((p) => insideGhost(p.u, p.v))).toBe(true);
  });
  it('is deterministic for a seed and differs between seeds', () => {
    expect(sampleMask(insideGhost, 50, 5)).toEqual(sampleMask(insideGhost, 50, 5));
    expect(sampleMask(insideGhost, 50, 5)).not.toEqual(sampleMask(insideGhost, 50, 6));
  });
  it('terminates with an empty result on an empty mask', () => {
    expect(sampleMask(() => false, 1000)).toEqual([]);
  });
  it('handles zero, negative and NaN counts', () => {
    expect(sampleMask(insideGhost, 0)).toEqual([]);
    expect(sampleMask(insideGhost, -4)).toEqual([]);
    expect(sampleMask(insideGhost, Number.NaN)).toEqual([]);
  });
  it('property: never more than requested, always inside, for any count and seed', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 1e6 }), (n, seed) => {
        const pts = sampleMask(insideGhost, n, seed);
        return pts.length <= n && pts.every((p) => insideGhost(p.u, p.v));
      }),
      { numRuns: 60 },
    );
  });
  it('mulberry32 stays in [0, 1)', () => {
    const r = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = r();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('particleCap', () => {
  it('caps phones at 900 and larger screens at 2500', () => {
    expect(particleCap(360)).toBe(PARTICLES_MOBILE);
    expect(particleCap(767)).toBe(PARTICLES_MOBILE);
    expect(particleCap(768)).toBe(PARTICLES_DESKTOP);
    expect(particleCap(1440)).toBe(2500);
    expect(PARTICLES_MOBILE).toBe(900);
  });
});

describe('buildParticles and stepParticle', () => {
  const box = { left: 100, top: 50, width: 320, height: 400 };
  const still = { x: 0, y: 0, active: false };

  it('places every particle inside the box', () => {
    const ps = buildParticles(box, 300);
    expect(ps).toHaveLength(300);
    for (const p of ps) {
      expect(p.hx).toBeGreaterThanOrEqual(box.left);
      expect(p.hx).toBeLessThanOrEqual(box.left + box.width);
      expect(p.hy).toBeGreaterThanOrEqual(box.top);
      expect(p.hy).toBeLessThanOrEqual(box.top + box.height);
    }
  });

  it('pushes a particle away from the pointer, then settles back near home', () => {
    const p = buildParticles(box, 1)[0] as Particle;
    const start = { x: p.x, y: p.y };
    const pointer = { x: p.x - 10, y: p.y, active: true };
    let t = 0;
    for (let i = 0; i < 20; i++) {
      stepParticle(p, pointer, t, 1 / 60);
      t += 1 / 60;
    }
    expect(Math.hypot(p.x - p.hx, p.y - p.hy)).toBeGreaterThan(1);
    expect(p.x).toBeGreaterThan(start.x); // moved away from a pointer on its left
    for (let i = 0; i < 600; i++) {
      stepParticle(p, still, t, 1 / 60);
      t += 1 / 60;
    }
    expect(Math.hypot(p.x - p.hx, p.y - p.hy)).toBeLessThan(4);
  });

  it('ignores a pointer outside its radius', () => {
    const p = buildParticles(box, 1)[0] as Particle;
    const far = { x: p.x + POINTER_RADIUS + 50, y: p.y, active: true };
    const a = { ...p };
    const b = { ...p };
    stepParticle(a, far, 1, 1 / 60);
    stepParticle(b, still, 1, 1 / 60);
    expect(a).toEqual(b);
  });

  it('property: positions stay finite and bounded for any dt', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -1, max: 5, noNaN: true }), { minLength: 1, maxLength: 60 }), (dts) => {
        const p = buildParticles(box, 1)[0] as Particle;
        let t = 0;
        for (const dt of dts) {
          stepParticle(p, { x: p.x, y: p.y + 3, active: true }, t, dt);
          t += Math.max(0, dt);
        }
        return Number.isFinite(p.x) && Number.isFinite(p.y) && Math.hypot(p.x - p.hx, p.y - p.hy) < 400;
      }),
      { numRuns: 60 },
    );
  });
});

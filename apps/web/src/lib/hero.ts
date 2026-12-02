/**
 * Hero canvas: a ghost made of glowing particles, drifting over a few stars.
 * Canvas 2D, no libraries. Runs only while the hero is on screen and the tab is visible.
 * Under reduced motion it draws one static frame and never starts a loop or reads the pointer.
 */
import {
  GHOST_ASPECT,
  buildParticles,
  particleCap,
  mulberry32,
  stepParticle,
  type Particle,
  type Pointer,
} from './particles.js';
import { reducedMotion } from './motion.js';

interface Star {
  x: number;
  y: number;
  r: number;
  ph: number;
}

const COLOURS = ['rgba(94,240,214,0.5)', 'rgba(150,246,230,0.76)', 'rgba(236,255,251,1)'] as const;
const STAR_COUNT = 70;

export function startHero(canvas: HTMLCanvasElement, host: HTMLElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => undefined;
  const g = ctx;

  let particles: Particle[] = [];
  let stars: Star[] = [];
  let width = 0;
  let height = 0;
  let dpr = 1;
  let raf = 0;
  let last = 0;
  let clock = 0;
  let onScreen = true;
  const still = reducedMotion();
  const pointer: Pointer = { x: -9999, y: -9999, active: false };

  function layout(): void {
    const rect = host.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // The ghost is centred a little below the middle and sized to the shorter side.
    const gh = Math.min(height * 0.68, (width * 0.82) / GHOST_ASPECT, 640);
    const gw = gh * GHOST_ASPECT;
    particles = buildParticles({ left: (width - gw) / 2, top: height * 0.5 - gh * 0.48, width: gw, height: gh }, particleCap(width));
    const rand = mulberry32(99);
    stars = Array.from({ length: STAR_COUNT }, () => ({ x: rand() * width, y: rand() * height * 0.8, r: 0.5 + rand() * 0.9, ph: rand() * 6.28 }));
  }

  function draw(): void {
    g.clearRect(0, 0, width, height);
    g.fillStyle = 'rgba(236,232,223,0.8)';
    for (const s of stars) {
      g.globalAlpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(clock * 0.8 + s.ph));
      g.fillRect(s.x, s.y, s.r, s.r);
    }
    g.globalAlpha = 1;
    for (let bucket = 0; bucket < 3; bucket++) {
      g.fillStyle = COLOURS[bucket] as string;
      for (const p of particles) {
        if (p.b === bucket) g.fillRect(p.x, p.y, p.s, p.s);
      }
    }
  }

  function frame(now: number): void {
    raf = 0;
    const dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    clock += Math.min(dt, 0.05);
    for (const p of particles) stepParticle(p, pointer, clock, dt);
    draw();
    if (running()) raf = requestAnimationFrame(frame);
  }

  const running = (): boolean => !still && onScreen && document.visibilityState === 'visible';
  function sync(): void {
    if (running() && !raf) {
      last = 0;
      raf = requestAnimationFrame(frame);
    } else if (!running() && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  layout();
  if (still) {
    for (const p of particles) {
      p.x = p.hx;
      p.y = p.hy;
    }
    draw();
  }

  const ro = new ResizeObserver(() => {
    layout();
    if (still || !raf) draw();
  });
  ro.observe(host);
  const io = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    sync();
  });
  io.observe(host);
  document.addEventListener('visibilitychange', sync);

  const onMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    const rect = host.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
    pointer.active = pointer.y >= 0 && pointer.y <= rect.height;
  };
  const onLeave = (): void => {
    pointer.active = false;
  };
  if (!still) {
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    sync();
  }

  return () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', sync);
    window.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', onLeave);
  };
}

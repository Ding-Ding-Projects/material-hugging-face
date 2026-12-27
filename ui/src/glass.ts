// How much glass the window wears. Full: panes let the lights through and what floats blurs what is
// under it. Light: the same panes, nothing blurs. Solid: no see-through surface at all.
// Left to itself it starts full and steps down for good reasons only: the system asks for less
// transparency, the person asks for more contrast, or this computer draws too slowly.
import type { Settings } from './settings';
import type { Roles } from './roles';

export type Glass = 'full' | 'light' | 'solid';
let slow = false;
const wantsSolid = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-transparency: reduce)').matches;

export function glassFor(s: Pick<Settings, 'glass' | 'contrast'>): Glass {
  if (s.contrast) return 'solid';
  if (s.glass !== 'auto') return s.glass;
  return wantsSolid() ? 'solid' : slow ? 'light' : 'full';
}

/** The colours as this much glass shows them. What has no blur behind it gets its opaque twin; solid also puts the lights out. */
export function dressed(r: Roles, glass: Glass): Roles {
  if (glass === 'full') return r;
  if (glass === 'light') return { ...r, pop: r.o2 };
  const off = 'transparent';
  return { ...r, s0: r.o0, s1: r.o1, s2: r.o2, s3: r.o3, s4: r.o4, pop: r.o2, l1: off, l2: off, l3: off, l4: off };
}

/** The middle time between frames, in milliseconds. A few long ones are work, not a weak computer. */
export const middle = (frames: number[]): number => [...frames].sort((a, b) => a - b)[Math.floor(frames.length / 2)] ?? 0;
const TOO_SLOW = 34;

/** Watches one second of movement. Two slow ones in a row and the blur goes, until the app starts again. */
export function watchFrames(stepDown: () => void): void {
  if (typeof requestAnimationFrame !== 'function' || slow) return;
  let bad = 0, resting = 0;
  const look = () => {
    if (slow || document.hidden) return;
    const frames: number[] = [];
    let last = 0;
    const tick = (now: number) => {
      if (last) frames.push(now - last);
      last = now;
      if (frames.length < 45) { requestAnimationFrame(tick); return; }
      bad = middle(frames) > TOO_SLOW ? bad + 1 : 0;
      if (bad >= 2) { slow = true; removeEventListener('hashchange', soon); stepDown(); }
    };
    requestAnimationFrame(tick);
  };
  const soon = () => { clearTimeout(resting); resting = window.setTimeout(look, 40); };
  addEventListener('hashchange', soon);
}

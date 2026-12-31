// Paints the film on one canvas: the world with its islands and files, the agent that walks through it,
// the sheet it writes on and the machine its commands run in. It draws at most 30 pictures a second and
// far fewer when nothing moves, because the graphics card has a model to run as well.
import { shapePath, type Shape } from '../../shapes';
import type { Reel } from './reel';
import { lasts, type Row, type Scene } from './scenes';
import { bounds, build, type Spot, spotsOf, type World } from './world';

type Rect = { x: number; y: number; w: number; h: number };
type Mood = 'calm' | 'look' | 'think' | 'ask' | 'wow' | 'sad';
export interface Look { still: boolean; words: { commands: string; web: string; root: string; more: (n: number) => string; ask: string; tests: (pass: number, all: number) => [string, string]; each: (n: number) => string }; safe: (key: string, text?: string) => string; room: { top: number; bottom: number; right: number } }

const NAMES = ['surface', 'surface-container-low', 'surface-container', 'surface-container-high', 'surface-container-highest', 'on-surface', 'on-surface-variant', 'outline-variant', 'primary', 'on-primary', 'primary-container', 'on-primary-container', 'secondary-container', 'on-secondary-container', 'tertiary', 'on-tertiary', 'error', 'on-error', 'inverse-surface', 'inverse-on-surface'] as const;
type Ink = Record<(typeof NAMES)[number], string> & { good: string; 'on-good': string; machine: string; 'on-machine': string };
const SPARE: Ink = { surface: '#faf8ff', 'surface-container-low': '#f4f3fa', 'surface-container': '#eeedf4', 'surface-container-high': '#e8e7ef', 'surface-container-highest': '#e2e2e9', 'on-surface': '#1a1b21', 'on-surface-variant': '#45464f', 'outline-variant': '#c5c6d0', primary: '#2256d0', 'on-primary': '#fff', 'primary-container': '#dbe1ff', 'on-primary-container': '#00174b', 'secondary-container': '#dce1f9', 'on-secondary-container': '#141b2c', tertiary: '#00813a', 'on-tertiary': '#fff', error: '#c4201f', 'on-error': '#fff', good: '#0f7452', 'on-good': '#fff', machine: '#1b1b21', 'on-machine': '#e4e1e9', 'inverse-surface': '#2f3036', 'inverse-on-surface': '#f1f0f7' };

/** A value that glides to where it should be and never swings past it. */
class Glide { v = 0; private s = 0; constructor(public at: number, private slow = 0.32) {} go(to: number, dt: number, still: boolean): number { if (still) { this.at = to; this.v = 0; return to; } const w = 2 / this.slow, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = this.at - to, m = (this.s + w * d) * dt; this.s = (this.s - w * m) * e; const n = to + (d + m) * e; this.v = dt ? (n - this.at) / dt : 0; this.at = n; return n; } }
const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
const bareLines = (t = '') => Math.min(40, t.replace(/\n+$/, '').split('\n').length);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp = (a: Rect, b: Rect, t: number): Rect => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) });

export class Stage {
  private g: CanvasRenderingContext2D | null; private ink: Ink = SPARE; private sans = 'system-ui, sans-serif'; private mono = 'Consolas, monospace'; private inkAge = 1e9;
  private w = 0; private h = 0; private time = 0; private world: World = { islands: [], tiles: new Map() }; private of?: Scene[];
  private cam = { x: new Glide(0, 0.5), y: new Glide(0, 0.5), z: new Glide(0.7, 0.5) }; private hero = { x: new Glide(0, 0.36), y: new Glide(0, 0.36) }; private first = true;
  private trail: { x: number; y: number; t: number }[] = []; private open = new Map<string, { scene: Scene; a: Glide }>(); private dim = new Glide(1, 0.3); private shapes = new Map<string, Path2D>(); private born = new Map<string, number>();
  /** True while something still glides, so the next picture is worth its cost. */
  moving = true;
  constructor(private canvas: HTMLCanvasElement, private look: Look) { this.g = typeof canvas.getContext === 'function' ? canvas.getContext('2d', { alpha: false }) : null; }
  set(look: Partial<Look>): void { Object.assign(this.look, look); }

  private size(): boolean {
    const r = this.canvas.getBoundingClientRect(), d = Math.min(2, globalThis.devicePixelRatio || 1), w = Math.round(r.width), h = Math.round(r.height); if (!w || !h || !this.g) return false;
    if (this.canvas.width !== Math.round(w * d) || this.canvas.height !== Math.round(h * d)) { this.canvas.width = Math.round(w * d); this.canvas.height = Math.round(h * d); this.moving = true; } this.w = w; this.h = h; this.g.setTransform(d, 0, 0, d, 0, 0); return true;
  }
  private colours(): void { const s = getComputedStyle(this.canvas), ink = { ...SPARE }; for (const n of NAMES) { const v = s.getPropertyValue(`--md-sys-color-${n}`).trim(); if (v) ink[n] = v; } if (document.documentElement.dataset.dark === 'true') { ink.good = '#7bdcb5'; ink['on-good'] = '#00382a'; ink.machine = ink['surface-container-highest']; ink['on-machine'] = ink['on-surface']; } this.ink = ink; this.sans = s.fontFamily || this.sans; this.mono = s.getPropertyValue('--mono').trim() || this.mono; this.inkAge = 0; }
  private shape(s: Shape): Path2D { let p = this.shapes.get(s); if (!p) { p = new Path2D(shapePath(s)); this.shapes.set(s, p); } return p; }
  private box(r: Rect, radius: number, fill: string): void { const g = this.g!; g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, Math.max(0, Math.min(radius, r.w / 2, r.h / 2))); g.fillStyle = fill; g.fill(); }
  private text(t: string, x: number, y: number, o: { size: number; mono?: boolean; weight?: number; ink?: string; align?: CanvasTextAlign; most?: number }): number {
    const g = this.g!; g.font = `${o.weight ?? 450} ${o.size}px ${o.mono ? this.mono : this.sans}`; g.fillStyle = o.ink ?? this.ink['on-surface']; g.textAlign = o.align ?? 'left'; g.textBaseline = 'middle';
    if (o.most && g.measureText(t).width > o.most) { let a = 0, b = t.length; while (a < b) { const m = (a + b + 1) >> 1; if (g.measureText(`${t.slice(0, m)}…`).width <= o.most) a = m; else b = m - 1; } t = `${t.slice(0, a)}…`; } g.fillText(t, x, y); return g.measureText(t).width;
  }
  private wrap(t: string, size: number, wide: number, most: number, weight = 450): string[] {
    const g = this.g!; g.font = `${weight} ${size}px ${this.sans}`; const out: string[] = [];
    for (const para of t.split(/\n+/)) { let l = ''; for (const part of para.match(/[\u2e80-\uffef]|[^\s\u2e80-\uffef]+\s*|\s+/g) ?? []) { if (l && g.measureText(l + part.trimEnd()).width > wide) { out.push(l.trimEnd()); l = ''; if (out.length === most) { out[most - 1] = `${out[most - 1].slice(0, -1)}…`; return out; } } l += part; while (g.measureText(l).width > wide && l.length > 8) { let n = l.length; while (n > 4 && g.measureText(l.slice(0, n)).width > wide) n--; out.push(l.slice(0, n)); l = l.slice(n); if (out.length === most) return out; } } if (l.trim()) out.push(l.trimEnd()); if (out.length >= most) return out.slice(0, most); }
    return out;
  }

  /** One picture. dt in seconds. */
  paint(reel: Reel, dt: number, o: { asking: boolean; waiting: boolean; end: boolean }): void {
    if (!this.size()) return; const g = this.g!, still = this.look.still; this.time += dt; if ((this.inkAge += dt) > 1) this.colours(); const ink = this.ink;
    const scenes = reel.cut(), s = reel.now(); if (this.of !== scenes) { this.of = scenes; this.world = build(scenes); }
    g.fillStyle = ink.surface; g.fillRect(0, 0, this.w, this.h); this.backdrop();
    if (!s) { this.face(this.w / 2, this.h / 2, 120, reel.session?.tool === 'opencode' ? 'clover' : 'cookie', 'think'); return; }
    const n = reel.at, long = lasts(s, reel.waits && !reel.live), part = Math.min(1, reel.t / long), room = this.look.room, area: Rect = { x: 36, y: room.top, w: Math.max(200, this.w - 72 - room.right), h: Math.max(160, this.h - room.top - room.bottom) };
    // Where the agent goes in this scene.
    const spots = spotsOf(this.world, s), spot = spots[Math.min(spots.length - 1, Math.floor(part * spots.length))], all = bounds(this.world, n), sheet = s.kind === 'write' || s.kind === 'run', none = !this.world.islands.some((i) => i.first <= n);
    const isTile = spot && 'path' in spot && 'name' in spot; if (spot) { this.hero.x.go(spot.x + spot.w / 2 + (isTile ? 26 : -10), dt, still || this.first); this.hero.y.go(spot.y - (isTile ? 44 : spot.h / 2 - 14), dt, still || this.first); } else if (none) { this.hero.x.go(0, dt, true); this.hero.y.go(0, dt, true); } else { this.hero.x.go(this.hero.x.at, dt, still); this.hero.y.go(this.hero.y.at, dt, still); }
    // The camera: near for reading, further off to see the whole folder.
    let to: Rect = { x: all.x, y: all.y, w: all.w + 160, h: all.h + 160 }; if (spot && !o.end) { const isle = isTile ? this.world.islands[(spot as unknown as { island: number }).island] : spot as Spot; to = { x: mix(isle.x, spot.x, 0.35), y: mix(isle.y, spot.y, 0.35), w: isle.w + 260, h: isle.h + 170 }; }
    const zoom = Math.max(0.3, Math.min(sheet ? 1.35 : 1.15, area.w / to.w, area.h / to.h)), z = this.cam.z.go(zoom, dt, still || this.first), cx = this.cam.x.go(to.x, dt, still || this.first), cy = this.cam.y.go(to.y, dt, still || this.first);
    const put = (x: number, y: number): [number, number] => [area.x + area.w / 2 + (x - cx) * z, area.y + area.h / 2 + (y - cy) * z]; this.first = false;
    // Sheets open from their file, and go back to it.
    for (const [k, p] of this.open) { const stay = p.scene.key === s.key && !o.end; if (stay) p.scene = s; if (p.a.go(stay ? 1 : 0, dt, still) < 0.01 && !stay) this.open.delete(k); } if (sheet && !o.end && !this.open.has(s.key)) this.open.set(s.key, { scene: s, a: new Glide(still ? 1 : 0, 0.3) });
    const covered = sheet || o.asking || o.end || s.kind === 'task' || s.kind === 'say', dim = this.dim.go(covered ? (o.end ? 0.14 : s.kind === 'say' && !o.asking ? 0.55 : 0.3) : 1, dt, still);
    g.save(); g.globalAlpha = dim; const files = this.isles(put, z, n, spot, part, still); g.restore(); this.path(put, z, dt, still); g.save(); g.globalAlpha = dim; for (const f of files) f(); g.restore();
    let place: [number, number] = put(this.hero.x.at + 46, this.hero.y.at - 30), big = 96 * Math.max(0.75, Math.min(1.15, z)), mood: Mood = o.waiting ? 'think' : s.kind === 'think' ? 'think' : s.bad && (s.kind !== 'run' || part > 0.5) ? 'sad' : s.kind === 'look' || s.kind === 'write' ? 'look' : s.tests && !s.tests.fail && part > 0.5 ? 'wow' : 'calm';
    const shift = (x: number, y: number, a: number) => { place = [mix(place[0], x, a), mix(place[1], y, a)]; };
    for (const { scene, a } of this.open.values()) { const home = spotsOf(this.world, scene)[0], p = ease(a.at), [hx, hy] = home ? put(home.x, home.y) : [this.w / 2, this.h / 2], from: Rect = { x: hx - 118 * z, y: hy - 29 * z, w: 236 * z, h: 58 * z }, r = this.sheet(scene, area, from, p, scene.key === s.key ? (still ? 1e9 : reel.t) : 1e9, scene.key === s.key ? long : 1, reel.live && scene.running); if (scene.key === s.key) shift(Math.min(r.x + r.w - 6, this.w - 70), Math.min(r.y + r.h * 0.72, this.h - room.bottom - 40), p); }
    if (s.kind === 'task' && !o.end && !o.asking) this.card(s, area, reel.t, long, still, shift); if (s.kind === 'say' && !o.end && !o.asking) this.speech(s, area, reel.t, long, reel.live, still, shift);
    if (o.asking) { mood = 'ask'; shift(Math.max(70, this.w / 2 - 440), this.h * 0.4, 1); } if (o.end) { mood = s.bad ? 'sad' : 'wow'; shift(this.w / 2, area.y + area.h * 0.86, 1); big = 120; }
    const far = Math.hypot(this.hero.x.v, this.hero.y.v), hop = still || covered ? 0 : Math.abs(Math.sin(this.time * 9)) * Math.min(26, far / 26), breath = still ? 0 : Math.sin(this.time * 2.2) * 3;
    const kids = [...reel.items.values()].filter((i) => i.name === 'helper' && i.state === 'running' && reel.live).length + (s.kind === 'helper' ? 1 : 0), kin: Shape = reel.session?.tool === 'opencode' ? 'cookie' : 'clover';
    for (let k = 0; k < Math.min(3, kids); k++) { const w = this.time * 0.7 + k * 2.1, x = place[0] + (still ? 90 + k * 60 : Math.cos(w) * 170), y = place[1] + (still ? 60 : Math.sin(w) * 80 + 30); this.face(x, y, 54, kin, 'look', still ? 0 : w); }
    this.face(place[0], place[1] - hop + breath, big, reel.session?.tool === 'opencode' ? 'clover' : 'cookie', mood, still ? 0 : (this.hero.x.at + this.hero.y.at) / 260, this.hero.x.v); if (mood === 'think') this.dots(place[0] + big * 0.5, place[1] - big * 0.62, still);
    if (s.kind === 'tool' && !o.asking && !o.end) this.chip(s.name ?? '', place[0] + big * 0.7, place[1] - 6);
    this.moving = far > 4 || Math.abs(this.cam.x.v) + Math.abs(this.cam.y.v) > 3 || Math.abs(this.cam.z.v) > 0.004 || Math.abs(this.dim.v) > 0.02 || [...this.open.values()].some((x) => Math.abs(x.a.v) > 0.02) || (reel.playing && (sheet || ['task', 'say', 'look', 'helper'].includes(s.kind)) && part < 1);
  }

  private backdrop(): void {
    const g = this.g!; g.save(); g.fillStyle = this.ink['primary-container']; g.globalAlpha = 0.28; const px = -this.cam.x.at * 0.05, py = -this.cam.y.at * 0.05, big = Math.max(this.w, this.h) / 1300;
    g.save(); g.translate(-180 + px, -220 + py); g.scale(8 * big, 8 * big); g.fill(this.shape('flower')); g.restore(); g.translate(this.w - 560 * big + px, this.h - 440 * big + py); g.scale(9 * big, 9 * big); g.fill(this.shape('cookie')); g.restore();
  }
  /** How far something has come in since it was first seen, for a small spring at its birth. */
  private age(key: string, still: boolean): number { let b = this.born.get(key); if (b === undefined) { b = this.time; this.born.set(key, b); } if (still) return 1; const x = Math.min(1, (this.time - b) / 0.45); if (x < 1) this.moving = true; return x >= 1 ? 1 : 1 - Math.cos(x * Math.PI * 1.5) * (1 - x) ** 1.6; }
  private isles(put: (x: number, y: number) => [number, number], z: number, n: number, spot: Spot | undefined, part: number, still: boolean): (() => void)[] {
    const later: (() => void)[] = [], g = this.g!, ink = this.ink, words = this.look.words, scenes = this.of ?? [], state = new Map<string, 'read' | 'write' | 'gone'>(); scenes.slice(0, n + 1).forEach((x, k) => { if (k === n && x.kind === 'look') return; for (const p of x.places) { if (x.kind === 'write') state.set(p, x.file?.how === 'delete' ? 'gone' : 'write'); else if (!state.has(p)) state.set(p, 'read'); } });
    for (const i of this.world.islands) {
      if (i.first > n) { this.born.delete(`${i.kind} ${i.path}`); continue; } const a = this.age(`${i.kind} ${i.path}`, still), [x, y] = put(i.x, i.y), w = i.w * z * a, h = i.h * z * a, here = spot === i || i.tiles.some((t) => t === spot); if (x + w / 2 < 0 || x - w / 2 > this.w || y + h / 2 < 0 || y - h / 2 > this.h || a <= 0) continue;
      this.box({ x: x - w / 2, y: y - h / 2, w, h }, 44 * z, i.kind === 'folder' ? ink[here ? 'surface-container-highest' : 'surface-container-high'] : ink['secondary-container']); if (a < 0.6) continue;
      const name = i.kind === 'commands' ? words.commands : i.kind === 'web' ? words.web : i.path || words.root; this.text(name, x - w / 2 + 30 * z, y - h / 2 + 34 * z, { size: 17 * z, mono: i.kind === 'folder', weight: 600, ink: i.kind === 'folder' ? ink['on-surface-variant'] : ink['on-secondary-container'], most: w - 60 * z });
      if (i.kind === 'commands') { const ran = scenes.slice(0, n + 1).filter((x) => x.kind === 'run').slice(-3); ran.forEach((r, k) => this.text(`${r.refused ? '-' : r.bad ? '×' : '>'} ${this.look.safe(`${r.key}l`, r.line).split('\n')[0]}`, x - w / 2 + 30 * z, y - h / 2 + (72 + k * 26) * z, { size: 15 * z, mono: true, ink: r.bad ? ink.error : ink['on-secondary-container'], most: w - 60 * z })); }
      if (i.kind === 'web') { const seen = scenes.slice(0, n + 1).filter((x) => x.kind === 'web').slice(-3); seen.forEach((r, k) => this.text(this.look.safe(`${r.key}w`, r.text).split('\n')[0], x - w / 2 + 30 * z, y - h / 2 + (72 + k * 26) * z, { size: 15 * z, ink: ink['on-secondary-container'], most: w - 60 * z })); }
      for (const t of i.tiles) {
        if (t.first > n) { this.born.delete(t.path); continue; } const b = this.age(t.path, still), [tx, ty] = put(t.x, t.y), at = t === spot, up = at ? 1 + 0.08 * ease(part * 4) : 1, tw = t.w * z * b * up, th = t.h * z * b * up, st = state.get(t.path), r: Rect = { x: tx - tw / 2, y: ty - th / 2, w: tw, h: th };
        later.push(() => { if (at) { g.save(); g.globalAlpha *= 0.22; this.box({ x: r.x - 8 * z, y: r.y - 8 * z, w: r.w + 16 * z, h: r.h + 16 * z }, 40 * z, ink.primary); g.restore(); } const fill = at ? 'primary' : st === 'write' ? 'primary-container' : st === 'read' ? 'secondary-container' : 'surface-container-low', on = at ? 'on-primary' : st === 'write' ? 'on-primary-container' : st === 'read' ? 'on-secondary-container' : 'on-surface';
        this.box(r, (at ? 30 : 16) * z, ink[fill]); if (b < 0.6) return; this.paper(r.x + 18 * z, ty, 17 * z, ink[on]); const l = this.look.safe(t.path, t.name); this.text(l, r.x + 42 * z, ty + z, { size: 16 * z, mono: true, weight: 500, ink: ink[on], most: tw - 58 * z }); if (st === 'gone') { g.fillStyle = ink[on]; g.fillRect(r.x + 40 * z, ty, Math.min(tw - 58 * z, l.length * 9.6 * z), 2 * z); } });
      }
      if (i.more) this.text(words.more(i.more), x + w / 2 - 26 * z, y - h / 2 + 34 * z, { size: 14 * z, align: 'right', ink: ink['on-surface-variant'] });
    } return later;
  }
  private paper(x: number, y: number, s: number, ink: string): void { const g = this.g!; g.save(); g.translate(x - s * 0.1, y - s / 2); g.strokeStyle = ink; g.lineWidth = Math.max(1, s * 0.1); g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 0.5, 0); g.lineTo(s * 0.8, s * 0.3); g.lineTo(s * 0.8, s); g.lineTo(0, s); g.closePath(); g.moveTo(s * 0.5, 0); g.lineTo(s * 0.5, s * 0.3); g.lineTo(s * 0.8, s * 0.3); g.stroke(); g.restore(); }
  /** The way it came, as dots that fade. */
  private path(put: (x: number, y: number) => [number, number], z: number, dt: number, still: boolean): void {
    const x = this.hero.x.at, y = this.hero.y.at, last = this.trail.at(-1); if (!still && (!last || Math.hypot(last.x - x, last.y - y) > 26)) this.trail.push({ x, y, t: 0 }); const g = this.g!; g.save(); g.fillStyle = this.ink.primary;
    this.trail = this.trail.filter((p) => (p.t += dt) < 7).slice(-90); for (const p of this.trail) { const [a, b] = put(p.x + 46, p.y - 4); g.globalAlpha = 0.75 * (1 - p.t / 7) * this.dim.at; g.beginPath(); g.arc(a, b, 3.6 * Math.max(0.6, z), 0, 7); g.fill(); } g.restore();
  }

  private sheet(s: Scene, area: Rect, from: Rect, p: number, t: number, long: number, live: boolean): Rect {
    const g = this.g!, ink = this.ink, run = s.kind === 'run', split = run && !!s.tests && area.w > 760, w = Math.min(run ? 760 : 980, area.w - (split ? 0 : 40)), wide = split ? Math.min(w, area.w * 0.52) : w, rows = run ? Math.max(6, bareLines(s.output)) * 28 + 130 : (s.rows?.length ?? 0) * 36 + 130, h = Math.min(Math.max(split ? 460 : 260, rows), run ? 560 : 580, area.h - 10), to: Rect = { x: split ? area.x + 20 : area.x + (area.w - wide) / 2, y: area.y + (area.h - h) / 2, w: wide, h }, r = lerp(from, to, p);
    g.save(); if (!this.look.still) { g.shadowColor = 'rgba(0,0,0,.22)'; g.shadowBlur = 34 * p; g.shadowOffsetY = 12 * p; } g.globalAlpha = Math.min(1, p * 4); this.box(r, mix(16, 34, p), run ? ink.machine : ink['surface-container-low']); g.shadowColor = 'transparent'; g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, mix(16, 34, p)); g.clip(); g.globalAlpha = ease((p - 0.55) / 0.45);
    if (run) this.machine(s, r, t, long, live); else this.code(s, r, t, long, live); g.restore(); if (split && p > 0.7) this.marks(s, { x: to.x + to.w + 50, y: to.y + 26, w: area.x + area.w - to.x - to.w - 70, h: to.h - 40 }, t, long); return r;
  }
  private code(s: Scene, r: Rect, t: number, long: number, live: boolean): void {
    const g = this.g!, ink = this.ink, size = r.w > 700 ? 18 : 14, line = Math.round(size * 1.95), head = 70, f = s.file!; g.fillStyle = ink['surface-container-high']; g.fillRect(r.x, r.y, r.w, head); this.paper(r.x + 30, r.y + head / 2, 22, ink['on-surface']); const add = `+${f.add ?? 0}`, del = `-${f.del ?? 0}`; let right = r.x + r.w - 28; g.font = `600 18px ${this.mono}`; right -= this.text(del, right, r.y + head / 2, { size: 18, mono: true, weight: 600, align: 'right', ink: ink.error }) + 14; right -= this.text(add, right, r.y + head / 2, { size: 18, mono: true, weight: 600, align: 'right', ink: ink.good }) + 20; this.text(this.look.safe(`${s.key}p`, f.to ? `${f.path} > ${f.to}` : f.path), r.x + 66, r.y + head / 2, { size: 19, mono: true, weight: 550, most: right - r.x - 80 });
    const rows = (s.rows ?? []).slice(0, 160), safe = this.look.safe(`${s.key}c`, rows.map((x) => x.text).join('\n')).split('\n'), news = rows.filter((x) => x.kind !== ' ' && x.kind !== '@').length, part = Math.max(0, Math.min(1, (t - 500) / Math.max(400, Math.min(long, 9000) - 1300))), done = part * news;
    let seen = 0, y = 0; const laid: { row: Row; text: string; y: number; tall: number; share: number }[] = []; let focus = 0;
    rows.forEach((row, i) => { const fresh = row.kind === '+' || row.kind === '-', share = fresh ? Math.max(0, Math.min(1, done - seen)) : 1; if (fresh) seen++; const tall = row.kind === '+' ? line * ease(share * 3) : line; if (fresh && share > 0) focus = y + tall; laid.push({ row, text: safe[i] ?? '', y, tall, share }); y += tall; });
    const room = r.h - head - 28, top = Math.max(0, Math.min(Math.max(0, y - room), focus - room * 0.6)); g.save(); g.beginPath(); g.rect(r.x, r.y + head, r.w, r.h - head); g.clip();
    const newest = laid.filter((v) => v.row.kind === '+').at(-1);
    for (const l of laid) {
      const at = r.y + head + 14 + l.y - top; if (l.tall < 2 || at + l.tall < r.y + head || at > r.y + r.h) continue; const plus = l.row.kind === '+', gone = l.row.kind === '-', mid = at + l.tall / 2; if (l.row.kind === '@') { this.text('⋯', r.x + 60, mid, { size, ink: ink['on-surface-variant'] }); continue; }
      if (plus || (gone && l.share > 0)) { g.save(); g.globalAlpha *= 0.16 * (plus ? 1 : l.share); g.fillStyle = plus ? ink.good : ink.error; g.fillRect(r.x, at, r.w, l.tall); g.restore(); } this.text(String(l.row.n), r.x + 58, mid, { size: size - 4, mono: true, align: 'right', ink: ink['on-surface-variant'] }); if (plus || gone) this.text(l.row.kind, r.x + 74, mid, { size, mono: true, weight: 600, ink: plus ? ink.good : ink.error });
      const shown = plus ? l.text.slice(0, Math.ceil(l.text.length * Math.min(1, l.share * 1.05))) : l.text, x0 = r.x + 98; g.save(); if (gone) g.globalAlpha *= mix(1, 0.6, l.share); const wide = this.text(shown.replaceAll('\t', '  '), x0, mid, { size, mono: true, most: r.w - 120 }); if (gone && l.share > 0) { g.fillStyle = ink.error; g.fillRect(x0, mid, Math.min(wide, r.w - 120) * l.share, 2); } g.restore();
      if (plus && ((l.share > 0 && l.share < 1) || (live && l.share === 1 && l === newest)) && Math.floor(this.time * 2.4) % 2 === 0) { g.fillStyle = ink.primary; g.fillRect(x0 + Math.min(wide, r.w - 122) + 2, mid - size * 0.7, 3, size * 1.4); }
    } g.restore();
  }
  private machine(s: Scene, r: Rect, t: number, long: number, live: boolean): void {
    const g = this.g!, on = this.ink['on-machine'], size = r.w > 560 ? 16 : 13, line = Math.round(size * 1.7), cmd = this.look.safe(`${s.key}l`, s.line).split('\n')[0], typed = Math.ceil(cmd.length * Math.min(1, t / 550)); this.text('>', r.x + 30, r.y + 38, { size: 20, mono: true, weight: 700, ink: on }); this.text(cmd.slice(0, typed), r.x + 54, r.y + 38, { size: 19, mono: true, weight: 550, ink: on, most: r.w - 90 }); g.save(); g.globalAlpha *= 0.2; g.fillStyle = on; g.fillRect(r.x, r.y + 74, r.w, 1); g.restore();
    const all = this.look.safe(`${s.key}o`, s.output).replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').replace(/\r(?!\n)/g, '\n').replace(/\n+$/, '').split('\n'), part = live ? 1 : Math.max(0, Math.min(1, (t - 650) / Math.max(400, Math.min(long, 8000) * 0.55))), upto = Math.ceil(all.length * part), room = Math.floor((r.h - 100) / line), rows = all.slice(Math.max(0, upto - room), upto);
    rows.forEach((l, i) => { const bad = /^(?:not ok|FAIL|error|✖|✗|×)|\bfailed\b/i.test(l.trim()) && !/\b0 failed\b|^# fail 0/.test(l); this.text(l.replaceAll('\t', '  '), r.x + 30, r.y + 96 + i * line, { size, mono: true, ink: bad ? '#ffb4ab' : on, most: r.w - 56 }); }); if (live && Math.floor(this.time * 2.4) % 2 === 0) { g.fillStyle = on; g.fillRect(r.x + 30, r.y + 88 + rows.length * line, 9, size); }
    if (!live && part >= 1 && s.bad) { g.save(); g.strokeStyle = this.ink.error; g.lineWidth = 6; g.beginPath(); g.roundRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6, 31); g.stroke(); g.restore(); }
  }
  /** Each test as a shape that lands. When there are very many, one shape stands for several, and says so. */
  private marks(s: Scene, r: Rect, t: number, long: number): void {
    const g = this.g!, ink = this.ink, { pass, fail } = s.tests!, all = pass + fail, [big, small] = this.look.words.tests(pass, all), from = Math.min(long, 8000) * 0.45, part = this.look.still ? 1 : Math.max(0, Math.min(1, (t - from) / 1100)); if (part <= 0) return; g.save(); g.globalAlpha = ease(part * 3); this.text(big, r.x, r.y + 40, { size: Math.min(64, r.w / 5.6), weight: 460, most: r.w }); this.text(small, r.x, r.y + 92, { size: 19, ink: ink['on-surface-variant'], most: r.w }); g.restore();
    const holds = (c: number) => Math.max(4, Math.floor(r.w / c)) * Math.max(2, Math.floor((r.h - 150) / c)); let cell = 58; while (cell > 30 && holds(cell) < all) cell -= 4; const k0 = cell / 58, cols = Math.max(4, Math.floor(r.w / cell)), fits = holds(cell), each = Math.max(1, Math.ceil(all / fits)), red = Math.ceil(fail / each), total = Math.min(fits, Math.ceil(pass / each) + red); if (each > 1) this.text(this.look.words.each(each), r.x, r.y + 120, { size: 15, ink: ink['on-surface-variant'], most: r.w });
    for (let i = 0; i < total; i++) { const a = Math.max(0, Math.min(1, part * 2.2 - (i / total) * 1.2)); if (a <= 0) continue; const bad = i >= total - red, k = this.look.still ? 1 : 1 - Math.cos(a * Math.PI * 1.5) * (1 - a), x = r.x + (i % cols) * cell + 25 * k0, y = r.y + 145 + 25 * k0 + Math.floor(i / cols) * cell; g.save(); g.translate(x, y); g.rotate((1 - a) * -1.2); g.scale(0.5 * k * k0, 0.5 * k * k0); g.translate(-50, -50); g.fillStyle = bad ? ink.error : ink.primary; g.fill(this.shape(bad ? 'burst' : 'sunny')); g.strokeStyle = bad ? ink['on-error'] : ink['on-primary']; g.lineWidth = 8; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); if (bad) { g.moveTo(37, 37); g.lineTo(63, 63); g.moveTo(63, 37); g.lineTo(37, 63); } else { g.moveTo(33, 51); g.lineTo(45, 63); g.lineTo(68, 38); } g.stroke(); g.restore(); }
  }
  private card(s: Scene, area: Rect, t: number, long: number, still: boolean, shift: (x: number, y: number, a: number) => void): void {
    const g = this.g!, ink = this.ink, a = still ? 1 : Math.min(ease(t / 420), ease((long - t) / 260)), size = this.w > 900 ? 30 : 21, w = Math.min(880, area.w - 30), lines = this.wrap(this.look.safe(`${s.key}t`, s.text).trim(), size, w - 96, 6), h = 104 + lines.length * size * 1.4, x = area.x + (area.w - w) / 2, y = area.y + (area.h - h) / 2 - 30 + (1 - a) * 40; shift(x + w - 60, y + h + 30, a);
    g.save(); g.globalAlpha = a; this.box({ x, y, w, h }, 40, ink['primary-container']); this.text(this.look.words.ask, x + 48, y + 44, { size: 17, weight: 600, ink: ink['on-primary-container'] }); lines.forEach((l, i) => this.text(l, x + 48, y + 88 + i * size * 1.4, { size, ink: ink['on-primary-container'] })); g.restore();
  }
  private speech(s: Scene, area: Rect, t: number, long: number, live: boolean, still: boolean, shift: (x: number, y: number, a: number) => void): void {
    const g = this.g!, ink = this.ink, a = still ? 1 : live ? ease(t / 320) : Math.min(ease(t / 320), ease((long - t) / 240)), size = this.w > 900 ? 23 : 17, w = Math.min(820, area.w - 40), text = this.look.safe(`${s.key}s`, s.text).replace(/```[\s\S]*?(?:```|$)/g, ' … ').replace(/[*_`#>]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim(), whole = this.wrap(live ? text.slice(-2400) : text, size, w - 80, live ? 200 : 9), lines = whole.slice(-9), h = 60 + lines.length * size * 1.5, x = area.x + (area.w - w) / 2 + 50, y = area.y + (area.h - h) / 2 - 24 + (1 - a) * 26; shift(x - 34, y + h + 10, a);
    let left = still || live ? 1e9 : Math.ceil(text.length * Math.min(1, t / (Math.min(long, 6000) * 0.55))); g.save(); g.globalAlpha = a; this.box({ x, y, w, h }, 36, ink['surface-container-high']); g.beginPath(); g.arc(x + 20, y + h - 6, 13, 0, 7); g.arc(x + 4, y + h + 12, 6, 0, 7); g.fillStyle = ink['surface-container-high']; g.fill(); lines.forEach((l, i) => { if (left > 0) this.text(l.slice(0, left), x + 40, y + 44 + i * size * 1.5, { size }); left -= l.length + 1; }); g.restore();
  }
  private chip(t: string, x: number, y: number): void { const g = this.g!; g.font = `600 17px ${this.sans}`; const w = Math.min(340, g.measureText(t).width + 44); this.box({ x, y: y - 25, w, h: 50 }, 25, this.ink['secondary-container']); this.text(t, x + 22, y + 1, { size: 17, weight: 600, ink: this.ink['on-secondary-container'], most: w - 40 }); }
  private dots(x: number, y: number, still: boolean): void { const g = this.g!; g.save(); g.fillStyle = this.ink.primary; for (let i = 0; i < 3; i++) { g.globalAlpha = still ? 0.8 : 0.35 + 0.65 * Math.abs(Math.sin(this.time * 2 - i * 0.7)); g.beginPath(); g.arc(x + i * 19, y - i * 9 - (still ? 0 : Math.abs(Math.sin(this.time * 2 - i * 0.7)) * 7), 6 + i * 1.6, 0, 7); g.fill(); } g.restore(); }
  /** The agent: a shape of the app with a face. It is not a sign of the makers of the tools. */
  private face(x: number, y: number, size: number, shape: Shape, mood: Mood, turn = 0, speed = 0): void {
    const g = this.g!, tint = shape === 'clover' ? 'good' : 'primary', on = this.ink[`on-${tint}` as 'on-primary'], k = size / 100, wink = !this.look.still && this.time % 4.3 > 4.15 ? 0.15 : 1; g.save(); g.translate(x, y); g.save(); g.rotate(turn); g.scale(k, k); g.translate(-50, -50); g.fillStyle = this.ink[tint]; g.fill(this.shape(shape)); g.restore(); g.scale(k, k); g.fillStyle = on; g.strokeStyle = on; g.lineWidth = 5; g.lineCap = 'round';
    const dx = Math.max(-5, Math.min(5, speed / 60)), dy = mood === 'think' ? -4 : mood === 'look' ? 2 : 0; for (const e of [-13, 13]) { g.beginPath(); g.ellipse(e + dx, -5 + dy, 5.6, 7 * wink, 0, 0, 7); g.fill(); } g.beginPath();
    if (mood === 'ask') { g.arc(0, 15, 6, 0, 7); g.fill(); } else if (mood === 'wow') { g.arc(0, 9, 15, 0, Math.PI); g.closePath(); g.fill(); } else if (mood === 'sad') { g.arc(0, 24, 11, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); } else if (mood === 'think') { g.moveTo(-6, 14); g.lineTo(8, 13); g.stroke(); } else { g.arc(0, 7, 12, Math.PI * 0.18, Math.PI * 0.82); g.stroke(); } g.restore();
  }
}

// The one that turns the pages: where the film stands, and what comes next. Live it keeps close to what
// happens now; a session that is over plays from its stored steps, at any speed and from any place.
import { type MItem, type MSession, type Scene, cut, hurry, lasts, sumOf, type Sum, TOO_FAR } from './scenes';

export interface More { item: string; field: 'text' | 'output'; text: string }
export interface Told { id: string; seq?: number; session?: MSession; item?: MItem; more?: More; gone?: boolean }
/** All that the film needs of an app: read a session, and hear of it. */
export interface Source { read(id: string, after?: number): Promise<{ ok?: boolean; error?: string; session?: MSession; seq?: number; items?: MItem[] }>; on(fn: (e: Told) => void): () => void }

const BUSY = new Set(['starting', 'working', 'asking']);
export class Reel {
  session?: MSession; items = new Map<string, MItem>(); scenes: Scene[] = []; error = ''; gone = false;
  /** Which scene, and how far into it, in milliseconds of film. */
  at = 0; t = 0; playing = true; live = true; speed = 1; waits = false; skipped = 0;
  private off?: () => void; private dirty = true; private seq = 0; private heard = 0;
  constructor(private source: Source, readonly id: string, private changed: () => void = () => {}) {}

  async open(): Promise<void> {
    this.off = this.source.on((e) => this.hear(e)); await this.reread(0);
    if (!this.busy()) { this.live = false; this.at = 0; } else { this.cut(); this.at = Math.max(0, this.scenes.length - 1); }
    this.changed();
  }
  close(): void { this.off?.(); this.off = undefined; }
  private async reread(after: number): Promise<void> {
    const r = await this.source.read(this.id, after).catch((e) => ({ ok: false, error: (e as Error).message }) as Awaited<ReturnType<Source['read']>>);
    if (r.ok === false || !r.session) { this.error = r.error ?? ''; return; }
    this.session = r.session; for (const i of r.items ?? []) this.items.set(i.id, { ...i }); this.seq = r.seq ?? this.seq; this.dirty = true;
  }
  hear(e: Told): void {
    if (e.id !== this.id) return; if (e.item || e.more) this.heard = Date.now(); if (e.gone) { this.gone = true; this.changed(); return; }
    if (e.session) this.session = e.session; if (e.item) this.items.set(e.item.id, { ...e.item });
    if (e.more) { const i = this.items.get(e.more.item); if (i) i[e.more.field] = ((i[e.more.field] ?? '') + e.more.text).slice(-65_536); else void this.reread(this.seq).then(this.changed); }
    if (e.seq) this.seq = e.seq; this.dirty = true; this.changed();
  }
  busy(): boolean { return !!this.session && BUSY.has(this.session.state); }
  asks(): MItem[] { return [...this.items.values()].filter((i) => i.kind === 'ask' && i.open); }
  sum(): Sum { return sumOf([...this.items.values()]); }

  /** Cuts again when something came in. A scene keeps its key, so the film never jumps because of it. */
  cut(): Scene[] {
    if (!this.dirty || !this.session) return this.scenes; this.dirty = false;
    const key = this.scenes[this.at]?.key, was = this.scenes[this.at]?.kind; this.scenes = cut([...this.items.values()], this.session);
    if (!this.busy() && this.scenes.length) { const l = this.scenes.at(-1)!; this.scenes.push({ key: 'end', kind: 'end', at: l.until, until: l.until, ids: [], places: [], running: false, bad: this.session.state === 'failed', text: this.session.error }); }
    if (key !== undefined) { const n = this.scenes.findIndex((s) => s.key === key); if (n >= 0) this.at = n; else if (was === 'end') { this.at = Math.max(0, this.at); this.t = 0; } this.at = Math.min(this.at, Math.max(0, this.scenes.length - 1)); }
    return this.scenes;
  }
  now(): Scene | undefined { this.cut(); return this.scenes[this.at]; }
  /** Film that is still ahead, in milliseconds. */
  behind(): number { return this.scenes.slice(this.at + 1).reduce((n, s) => n + lasts(s, false), 0); }
  pace(): number { return this.live ? hurry(this.behind()) : this.speed; }

  /** Moves the film on. Gives true when another scene began. */
  tick(ms: number): boolean {
    const s = this.now(); if (!s || !this.playing) return false;
    if (this.live && this.behind() > TOO_FAR) { let left = this.behind(), n = this.at; while (left > 6000 && n < this.scenes.length - 1) { n++; left -= lasts(this.scenes[n], false); } this.skipped = n - this.at - 1; this.at = n; this.t = 0; return true; }
    this.t += ms * this.pace(); const long = lasts(s, this.waits && !this.live);
    if (this.t < long || (this.live && s.running)) return false;
    if (this.at >= this.scenes.length - 1) { this.t = Math.max(this.t, long); if (!this.live && s.kind === 'end') this.playing = false; return false; }
    this.at++; this.t = 0; this.skipped = 0; return true;
  }
  /** True when the newest scene has been shown and nothing new came: the agent thinks, or waits. */
  waiting(): boolean { const s = this.now(); return !!s && this.live && Date.now() - this.heard > 1400 && this.at >= this.scenes.length - 1 && !s.running && this.t >= lasts(s, false); }
  go(n: number): void { this.cut(); this.live = false; this.skipped = 0; this.at = Math.max(0, Math.min(this.scenes.length - 1, n)); this.t = 0; this.playing = true; this.changed(); }
  toLive(): void { this.cut(); this.live = true; this.playing = true; this.skipped = 0; this.at = Math.max(0, this.scenes.length - 1); this.t = 0; this.changed(); }
  pause(on = this.playing): void { this.playing = !on; if (!this.playing) this.live = false; else if (this.at >= this.scenes.length - 1 && !this.busy()) { this.at = 0; this.t = 0; } this.changed(); }
  /** The whole length and where it stands, for the strip below the film. */
  strip(): { parts: { from: number; size: number; kind: Scene['kind']; bad: boolean }[]; at: number; total: number; time: number } {
    this.cut(); const real = this.waits && !this.live, l = this.scenes.map((s) => lasts(s, real)), total = l.reduce((a, b) => a + b, 0) || 1; let from = 0;
    const parts = l.map((n, i) => { const p = { from: from / total, size: n / total, kind: this.scenes[i].kind, bad: !!this.scenes[i].bad }; from += n; return p; });
    const time = l.slice(0, this.at).reduce((a, b) => a + b, 0) + Math.min(this.t, l[this.at] ?? 0); return { parts, at: time / total, total, time };
  }
  seek(share: number): void { const s = this.strip(), n = s.parts.findIndex((p) => share < p.from + p.size), i = n < 0 ? s.parts.length - 1 : n; this.go(i); this.t = Math.max(0, (share - s.parts[i].from) * s.total); this.changed(); }
}

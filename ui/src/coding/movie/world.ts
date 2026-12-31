// The world of the film: every folder that the agent went to is an island, every file stands on one.
// A place keeps its spot for good, because spots are given in the order in which places were first met.
import type { Scene } from './scenes';

export interface Spot { x: number; y: number; w: number; h: number }
export interface Tile extends Spot { path: string; name: string; first: number; island: number }
export interface Island extends Spot { path: string; first: number; tiles: Tile[]; kind: 'folder' | 'commands' | 'web'; more: number }
export interface World { islands: Island[]; tiles: Map<string, Tile> }

const CELL = { w: 880, h: 540 }, TILE = { w: 236, h: 58 }, MOST = 12;
/** Cells in rings around the first one, wide before high, since a screen is wide. */
const CELLS: [number, number][] = (() => { const out: [number, number][] = []; for (let r = 0; r < 9; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (Math.max(Math.abs(x), Math.abs(y)) === r) out.push([x, y]); return out.sort((a, b) => Math.hypot(a[0], a[1] * 1.5) - Math.hypot(b[0], b[1] * 1.5) || a[1] - b[1] || b[0] - a[0]); })();
/** A small shift that is always the same for the same words, so that the world is not a table. */
export const nudge = (s: string, size: number): number => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973; return ((h % 201) / 100 - 1) * size; };
const folderOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const isFile = (p: string) => /\.[\w-]+$|^(?:Makefile|Dockerfile|LICENSE|README)$/.test(p.split('/').pop()!);

export function build(scenes: Scene[]): World {
  const islands: Island[] = [], by = new Map<string, Island>(), tiles = new Map<string, Tile>();
  const island = (path: string, first: number, kind: Island['kind'] = 'folder'): Island => {
    const key = `${kind} ${path}`, had = by.get(key); if (had) return had; const [cx, cy] = CELLS[Math.min(islands.length, CELLS.length - 1)];
    const i: Island = { path, first, kind, tiles: [], more: 0, w: 340, h: 170, x: cx * CELL.w + nudge(key, 34), y: cy * CELL.h + nudge(`${key}y`, 26) }; by.set(key, i); islands.push(i); return i;
  };
  scenes.forEach((s, n) => {
    if (s.kind === 'run') island('', n, 'commands'); if (s.kind === 'web') island('', n, 'web');
    for (const p of s.places) {
      if (tiles.has(p)) continue; if (!isFile(p)) { island(p === '.' ? '' : p, n); continue; }
      const i = island(folderOf(p), n); if (i.tiles.length >= MOST) { i.more++; continue; }
      const t: Tile = { path: p, name: p.split('/').pop()!, first: n, island: islands.indexOf(i), x: 0, y: 0, ...TILE }; i.tiles.push(t); tiles.set(p, t);
    }
  });
  for (const i of islands) {
    const cols = i.tiles.length > 8 ? 3 : i.tiles.length > 1 ? 2 : 1, rows = Math.max(1, Math.ceil(i.tiles.length / cols)); i.w = Math.max(320, cols * (TILE.w + 22) + 52); i.h = Math.max(160, 74 + rows * (TILE.h + 24) + 14);
    i.tiles.forEach((t, n) => { const c = n % cols, r = Math.floor(n / cols); t.x = i.x - i.w / 2 + 37 + c * (TILE.w + 22) + TILE.w / 2 + nudge(t.path, 5); t.y = i.y - i.h / 2 + 68 + r * (TILE.h + 24) + TILE.h / 2 + nudge(`${t.path}y`, 5) + (c % 2 ? 8 : 0); });
  }
  return { islands, tiles };
}
/** Where a scene plays: the spots it goes to one after the other, or nothing when it stays where it is. */
export function spotsOf(w: World, s: Scene): Spot[] {
  const found = (k: Island['kind']) => w.islands.find((i) => i.kind === k);
  if (s.kind === 'run') { const i = found('commands'); return i ? [i] : []; } if (s.kind === 'web') { const i = found('web'); return i ? [i] : []; }
  return s.places.map((p) => w.tiles.get(p) ?? w.islands.find((i) => i.kind === 'folder' && (i.path === p || i.path === folderOf(p)))).filter((x): x is Tile | Island => !!x);
}
/** The part of the world that is there by the given scene. */
export function bounds(w: World, n: number): Spot {
  const l = w.islands.filter((i) => i.first <= n); if (!l.length) return { x: 0, y: 0, w: 900, h: 560 };
  const a = Math.min(...l.map((i) => i.x - i.w / 2)), b = Math.max(...l.map((i) => i.x + i.w / 2)), c = Math.min(...l.map((i) => i.y - i.h / 2)), d = Math.max(...l.map((i) => i.y + i.h / 2)); return { x: (a + b) / 2, y: (c + d) / 2, w: b - a, h: d - c };
}

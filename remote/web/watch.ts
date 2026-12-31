// The film of a coding job on this page: the same film as in the app, fed with what the server passes on.
// From here a person can answer, give yes credits and stop. Nothing in it switches asking off.
import type { TemplateResult } from 'lit';
import { openMovie, type Movie } from '@app/coding/movie/view';
import type { Source, Told } from '@app/coding/movie/reel';
import type { MItem, MSession } from '@app/coding/movie/scenes';
import { ask, hear, S } from './net';
import { why } from './say';

const session = (j: any): MSession => ({ ...j, model: { label: j.model } });
const source: Source = {
  read: async (id, after) => { const r = await ask('agents.read', { id, after }); return r.ok ? { ok: true, session: session(r.session), seq: r.seq, items: r.items } : { ok: false, error: why(r) }; },
  on: (tell) => hear((topic, v) => {
    if (topic === 'agent' && v) tell(v as Told);
    else if (topic === 'agents') { for (const j of v ?? []) tell({ id: j.id, session: session(j) }); }
    // The line was gone for a while: read what was missed, one step at a time, so the film goes on where it was.
    else if (topic === 'again' && film) { const { id, seen } = film; void source.read(id, seen).then((r) => { if (!r.ok || film?.id !== id) return; tell({ id, session: r.session, seq: r.seq }); for (const item of r.items ?? []) tell({ id, item }); }); }
    if (topic === 'agent' && film && v?.id === film.id && v.seq) film.seen = v.seq;
  }),
};
let film: { id: string; movie: Movie; seen: number } | undefined;
const wanted = (id: string) => location.hash === `#/agents/${encodeURIComponent(id)}/watch`;
const shut = () => { film?.movie.close(); film = undefined; };

export interface FilmParts { name: (tool: string) => string; safe: (text?: string) => string; ask: (i: MItem) => TemplateResult; credits: () => TemplateResult | symbol; sign: () => TemplateResult; stop?: () => void; open: (ids: string[]) => void; changes: () => void }
/** Called with every drawing of the job: opens its film, draws it again, or takes it away. */
export function filmOf(id: string, parts?: FilmParts): void {
  if (film && (film.id !== id || !parts || !wanted(id))) shut(); if (!parts || !wanted(id)) return;
  if (film) { latest = parts; film.movie.redraw(); return; } latest = parts;
  // The film lies over the page, so it is put up once the page itself is drawn.
  queueMicrotask(() => {
    if (film || !wanted(id)) return; const back = () => { location.hash = `#/agents/${encodeURIComponent(id)}`; };
    film = { id, seen: 0, movie: openMovie({ source, id, name: (t) => latest!.name(t), model: (s) => String(s.model?.label ?? '').split('/').pop() ?? '', safe: (_key, text) => latest!.safe(text), back, ...(parts.stop ? { stop: () => latest!.stop?.() } : {}), ask: (i) => latest!.ask(i), credits: () => latest!.credits() as any, sign: () => latest!.sign(), open: (ids) => { back(); latest!.open(ids); }, changes: () => { back(); latest!.changes(); } }) };
  });
}
let latest: FilmParts | undefined; document.documentElement.toggleAttribute('data-no-full', !document.fullscreenEnabled);
addEventListener('hashchange', () => { if (film && !wanted(film.id)) shut(); });
hear((topic) => { if (topic === '' || S.phase !== 'in') shut(); });

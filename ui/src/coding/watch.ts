// Puts the film of a session over the window. The film itself knows nothing of this app; everything it
// may read or do comes from here.
import type { TemplateResult } from 'lit';
import { modelWhere } from './start';
import { type Movie, openMovie } from './movie/view';
import type { Source } from './movie/reel';
import { askView } from './parts';
import { followers, href, type Item, NAMES, run, safe, type Session } from './state';
import { yoloSign } from './yolo';
import { toast } from '../ui';
import { tp } from '../i18n';

const source: Source = { read: (id, after) => run('read', { id, after }), on: (f) => { followers.add(f as any); return () => { followers.delete(f as any); }; } };
/** A session of a terminal of the person's own: looked at again and again while the film is open, and only looked at. */
const outsideSource: Source = { read: (id) => run('follow-read', { id }), on: source.on };
let film: { id: string; movie: Movie } | undefined; const bad = (e: Error) => toast(e.message, { tone: 'error' });
const wanted = (id: string) => location.hash.startsWith(`#/code/${id}/watch`);

/** Opens the film of this session, or closes the one that is open. */
export function filmOf(s: Session | undefined, o: { credits: (s: Session) => TemplateResult | symbol; open: (s: Session, ids: string[]) => void }): void {
  if (film && film.id !== s?.id) { film.movie.close(); film = undefined; } if (!s || film || !wanted(s.id)) return;
  const id = s.id, back = () => { location.hash = href(id); };
  film = { id, movie: openMovie({ source, id, safe, name: (t) => NAMES[t as Session['tool']] ?? t, model: (x) => (x.model?.own ? tp('its own model', '佢自己嘅模型') : x.model?.label ? `${x.model.label}, ${modelWhere(x.model)}` : ''), back,
    stop: (x) => void run('stop', { id, all: !!x.yolo }).catch(bad), ask: (i, x) => askView(i as Item, NAMES[x.tool as Session['tool']], (choice, more = {}) => void run('answer', { id, item: i.id, choice, ...more }).catch(bad)),
    credits: (x) => o.credits(x as Session) as any, sign: (x) => yoloSign(x as Session), open: (ids) => o.open(s, ids), changes: () => { location.hash = href(id, 'changes'); } }) };
}
export function filmOutside(id: string): void {
  if (film?.id === id || !wanted(id)) return; if (film) film.movie.close();
  const look = (on = true) => void run('follow-watch', { id, on }).catch(on ? bad : () => {}), timer = setInterval(look, 60_000), movie = openMovie({ source: outsideSource, id, safe, name: (t) => NAMES[t as Session['tool']] ?? t, model: (x) => [x.model?.label, tp('in your own terminal', '喺你自己個終端機')].filter(Boolean).join(', '), back: () => { location.hash = '#/code'; } });
  look(); film = { id, movie: { ...movie, close: () => { clearInterval(timer); look(false); movie.close(); } } };
}
addEventListener('hashchange', () => { if (film && !wanted(film.id)) { film.movie.close(); film = undefined; } });

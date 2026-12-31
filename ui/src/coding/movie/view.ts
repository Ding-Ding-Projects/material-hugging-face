// The film of a coding session over the whole window: live while the agent works, or played again.
// It needs a source with read() and on(), and nothing else of an app. What a person can do from here
// (answer, stop, open something) is handed in, so each app decides that for itself.
import { nothing, render, type TemplateResult } from 'lit';
import { btn, icon, iconBtn, plain } from '../../c';
import { duration } from '../../hub/format';
import { tp } from '../../i18n';
import { onTop } from '../../layers';
import { reducedMotion } from '../../theme';
import { settings } from '../../settings';
import { html } from '../../words';
import { Reel, type Source } from './reel';
import { lasts, type MItem, type MSession, type Scene } from './scenes';
import { Stage } from './stage';
import { caption, ICONS, KINDS, waiting } from './words';

export interface MovieOptions {
  source: Source; id: string; name: (tool: string) => string; model?: (s: MSession) => string;
  /** Takes keys and passwords out of a text. The key says which text it is, so it is cleaned once. */
  safe: (key: string, text?: string) => string;
  back: () => void; stop?: (s: MSession) => void; ask?: (i: MItem, s: MSession) => TemplateResult; credits?: (s: MSession) => TemplateResult | typeof nothing; sign?: (s: MSession) => TemplateResult | typeof nothing;
  /** Opens the real step in the chat, or the changes. */
  open?: (ids: string[]) => void; changes?: () => void;
}
const SPEEDS = [1, 2, 4, 8, 16], clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** At most this many pictures a second, and this many when only the face breathes. */
export const PACE = { moving: 1000 / 30, calm: 1000 / 10 };
/** The wait until the next picture. Where drawing one is slow, as without a graphics card, there are fewer, so that at most a tenth of the time goes into them. */
export const paceOf = (moving: boolean, cost: number): number => Math.min(250, Math.max(moving ? PACE.moving : PACE.calm, cost * 10));

export interface Movie { close(): void; redraw(): void; reel: Reel; frames: number }
export function openMovie(o: MovieOptions): Movie {
  const backTo = () => (reel.session?.outside ? tp('Back to the list', '返去清單') : tp('Back to the chat', '返去對話'));
  const host = document.createElement('div'); host.className = 'film'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); host.setAttribute('aria-label', tp('The film of this session', '呢個工作階段嘅電影')); host.tabIndex = -1; document.body.append(host);
  const before = document.activeElement as HTMLElement | null, reel = new Reel(o.source, o.id, () => changed()); let stage: Stage | undefined, frame = 0, last = 0, over = false, quiet = 0, drawn = '', plan = true, cost = 0;
  const still = () => plain() || reducedMotion(settings.effective());
  const layer = onTop(host, () => o.back());
  const film: Movie = { reel, frames: 0, redraw: () => draw(), close: () => { if (over) return; over = true; cancelAnimationFrame(frame); clearTimeout(timer); reel.close(); layer(); document.removeEventListener('visibilitychange', wake); removeEventListener('resize', resized); if (document.fullscreenElement === host) void document.exitFullscreen(); host.remove(); before?.focus?.(); } };
  /** Whether a command in the film has not ended yet, as seen on screen. */
  const half = () => { const s = reel.now(); return s?.kind === 'run' && !plain() && reel.t < Math.min(8000, lasts(s, reel.waits && !reel.live)) * 0.5; };
  const who = () => o.name(reel.session?.tool ?? ''), look = () => ({ still: still(), safe: o.safe, words: { commands: tp('Commands', '指令'), web: tp('The internet', '互聯網'), root: reel.session?.folder.split(/[\\/]/).filter(Boolean).pop() ?? '', more: (n: number) => tp(`and ${n} more`, `仲有 ${n} 個`), ask: tp('You ask', '你問'), tests: (p: number, a: number): [string, string] => [tp(`${p} of ${a}`, `${p} / ${a}`), a - p ? tp(`tests passed, ${a - p} did not`, `個測試過咗，${a - p} 個唔過`) : tp('tests passed', '個測試過咗')], each: (n: number) => tp(`Each shape is ${n} tests`, `每個形狀代表 ${n} 個測試`) }, room: { top: 104, bottom: host.clientWidth < 700 ? 230 : 186, right: plan && reel.session?.plan?.length && host.clientWidth > 1100 ? 316 : 0 } });

  let timer = 0; const later = (ms: number) => { if (over || document.hidden) return; clearTimeout(timer); timer = window.setTimeout(() => { frame = requestAnimationFrame(tick); }, Math.max(0, ms - 6)); };
  function tick(now: number): void {
    if (over) return; const ms = last ? Math.min(250, now - last) : 0; last = now; const asking = !!reel.asks().length && reel.live;
    if (!asking && reel.tick(ms)) quiet = 0; const wait = reel.waiting(); quiet = wait ? quiet + ms : 0;
    if (!plain()) { const from = performance.now(); stage?.set(look()); stage?.paint(reel, ms / 1000, { asking, waiting: wait, end: reel.now()?.kind === 'end' }); film.frames++; cost += (performance.now() - from - cost) * 0.1; }
    const s = reel.now(), sign = `${s?.key} ${s?.running} ${half()} ${reel.playing} ${reel.live} ${asking} ${wait ? Math.floor(quiet / 1000) : ''} ${Math.floor(reel.strip().at * 400)}`; if (sign !== drawn) { drawn = sign; draw(); }
    if (!reel.playing && !stage?.moving) return; later(paceOf(!!stage?.moving && !plain(), cost));
  }
  /** Something came in, or a person pressed something: draw again, and wake up when it slept. */
  function changed(): void { if (over) return; drawn = ''; last = 0; later(0); }
  const wake = () => { if (!document.hidden) changed(); }, resized = () => changed(); document.addEventListener('visibilitychange', wake); addEventListener('resize', resized);

  function keys(e: KeyboardEvent): void {
    if ((e.target as HTMLElement).closest?.('input, textarea, mr-select') || e.ctrlKey || e.metaKey || e.altKey) return; const on: Record<string, () => void> = { ' ': () => reel.pause(), k: () => reel.pause(), Escape: () => o.back(), ArrowLeft: () => reel.go(reel.at - 1), ArrowRight: () => reel.go(reel.at + 1), Home: () => reel.go(0), l: () => { if (reel.busy()) reel.toLive(); }, f: full };
    if (e.key === ' ' && (e.target as HTMLElement).closest?.('button')) return; const f = on[e.key]; if (f) { e.preventDefault(); f(); }
  }
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void host.requestFullscreen?.().catch(() => {}); };
  const press = (e: PointerEvent) => { const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect(), to = (x: number) => reel.seek(Math.max(0, Math.min(0.9999, (x - r.left) / r.width))); el.setPointerCapture?.(e.pointerId); to(e.clientX); const move = (v: PointerEvent) => to(v.clientX), up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); }; el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); };

  function top(s: MSession): TemplateResult {
    return html`<div class="film-bar film-name">${iconBtn('arrow_back', backTo(), () => o.back())}<div><strong data-user-text>${s.title}</strong><small>${who()}${o.model ? `, ${o.model(s)}` : ''}</small></div></div>
      <div class="film-bar film-do">${s.yolo ? html`<span class="film-live hot">${plain() ? nothing : icon('local_fire_department')}${tp('Full yolo', '全放手')}</span>` : nothing}${reel.live && reel.busy() ? html`<span class="film-live">${plain() ? nothing : html`<i></i>`}${tp('Live', '直播')}</span>` : reel.busy() ? btn(tp('Back to live', '返去直播'), () => reel.toLive(), { icon: 'sensors', kind: 'tonal' }) : html`<span class="pill">${tp('Played again', '重播')}</span>`}${reel.busy() && o.stop ? btn(s.yolo ? tp('Stop everything', '停晒佢') : tp('Stop', '停'), () => o.stop!(s), { icon: 'stop', kind: 'tonal' }) : nothing}${plain() ? nothing : iconBtn('fullscreen', tp('Fill the whole screen', '全螢幕'), full)}</div>`;
  }
  function planView(s: MSession): TemplateResult | typeof nothing {
    if (!s.plan?.length) return nothing; const done = s.plan.filter((p) => p.state === 'done').length;
    return html`<section class="film-bar film-plan ${plan ? '' : 'shut'}"><button aria-expanded=${String(plan)} @click=${() => { plan = !plan; changed(); }}>${plain() ? nothing : icon('checklist')}<strong>${tp('Plan', '計劃')}</strong><span>${done} / ${s.plan.length}</span></button>${plan ? html`<ol>${s.plan.map((p) => html`<li class=${p.state ?? ''}>${plain() ? html`<i>${p.state === 'done' ? '[x]' : p.state === 'running' ? '[>]' : '[ ]'}</i>` : icon({ done: 'check_circle', running: 'progress_activity' }[p.state ?? ''] ?? 'radio_button_unchecked')}<span>${p.text}</span></li>`)}</ol>` : nothing}</section>`;
  }
  function strip(): TemplateResult {
    const p = reel.strip(), live = reel.live && reel.busy();
    return html`<div class="film-bar film-strip">${iconBtn(reel.playing ? 'pause' : 'play_arrow', reel.playing ? tp('Pause', '暫停') : tp('Play', '播放'), () => reel.pause())}<span class="film-time">${clock(p.time)}</span>
      <div class="film-line" role="slider" tabindex="0" aria-label=${tp('Where in the film', '播到邊')} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(p.at * 100)} aria-valuetext=${tp(`Scene ${reel.at + 1} of ${reel.scenes.length}`, `第 ${reel.at + 1} 場，共 ${reel.scenes.length} 場`)} @pointerdown=${press}>${p.parts.map((x, n) => html`<i class="${x.kind} ${x.bad ? 'bad' : ''} ${n === reel.at ? 'on' : ''}" style="left:${(x.from * 100).toFixed(2)}%;width:${(x.size * 100).toFixed(2)}%" title=${KINDS[x.kind]()}></i>`)}<b style="left:${(p.at * 100).toFixed(2)}%"></b></div>
      <span class="film-time">${live ? tp('now', '而家') : clock(p.total)}</span>${reel.session && o.credits && reel.busy() ? o.credits(reel.session) : nothing}
      ${live ? nothing : html`<button class="h-pill" @click=${() => { reel.speed = SPEEDS[(SPEEDS.indexOf(reel.speed) + 1) % SPEEDS.length]; changed(); }} aria-label=${tp(`Speed, now ${reel.speed} times`, `速度，而家 ${reel.speed} 倍`)}>${reel.speed}x</button><button class="h-pill ${reel.waits ? '' : 'on'}" aria-pressed=${String(!reel.waits)} @click=${() => { reel.waits = !reel.waits; changed(); }}>${tp('Skip waits', '跳過等候')}</button>`}</div>`;
  }
  function end(s: MSession, last: Scene): TemplateResult {
    const m = reel.sum(), fact = (a: string, b: string, hot = false) => html`<li class=${hot ? 'hot' : ''}><strong>${a}</strong><span>${b}</span></li>`, all = m.tests ? m.tests.pass + m.tests.fail : 0;
    return html`<section class="film-end"><h2 class="film-title" data-user-text>${s.title}</h2><p>${last.bad ? o.safe('film-end', last.text) || tp('It stopped with a problem.', '出咗問題停咗。') : o.model ? tp(`${who()} with ${o.model(s)}`, `${who()}，用 ${o.model(s)}`) : who()}</p>
      <ul>${fact(String(m.files), m.files === 1 ? tp('file changed', '個檔案改咗') : tp('files changed', '個檔案改咗'))}${fact(String(m.commands), m.failed ? tp(`commands, ${m.failed} failed`, `句指令，${m.failed} 句失敗`) : m.commands === 1 ? tp('command', '句指令') : tp('commands', '句指令'))}${m.tests ? fact(tp(`${m.tests.pass} of ${all}`, `${m.tests.pass} / ${all}`), tp('tests passed at the end', '最後過咗嘅測試'), !m.tests.fail) : nothing}${m.work > 999 ? fact(duration(m.work), tp('at work', '做咗')) : nothing}</ul>
      <div class="row wrap">${btn(tp('Play again', '再播'), () => reel.go(0), { icon: 'replay', important: true })}${o.changes && m.files ? btn(tp('Look at the changes', '睇改動'), o.changes, { icon: 'difference', kind: 'tonal' }) : nothing}${btn(backTo(), () => o.back(), { kind: 'text' })}</div></section>`;
  }
  /** One still picture for each scene, in words: for plain mode, and it is what a screen reader gets. */
  function words(s: Scene): TemplateResult {
    const text = s.kind === 'write' ? (s.rows ?? []).slice(0, 60).map((r) => `${r.kind} ${String(r.n).padStart(4)}  ${r.text}`).join('\n') : s.kind === 'run' ? `> ${s.line ?? ''}\n${(s.output ?? '').split('\n').slice(-24).join('\n')}` : s.kind === 'look' ? s.places.join('\n') : s.text ?? '';
    return html`<section class="film-words"><h2>${caption(s, who(), o.safe)}</h2>${text.trim() ? html`<pre tabindex="0">${o.safe(`${s.key}all`, text)}</pre>` : nothing}<div class="row wrap">${btn(tp('Scene before', '上一場'), () => reel.go(reel.at - 1), { disabled: reel.at < 1 })}${btn(tp('Next scene', '下一場'), () => reel.go(reel.at + 1), { disabled: reel.at >= reel.scenes.length - 1 })}<span>${tp(`Scene ${reel.at + 1} of ${reel.scenes.length}`, `第 ${reel.at + 1} 場，共 ${reel.scenes.length} 場`)}</span></div></section>`;
  }
  function draw(): void {
    if (over) return; const s = reel.session, now = reel.now(), ask = reel.live ? reel.asks()[0] : undefined, ending = now?.kind === 'end' && !ask, wait = reel.waiting();
    const said = !s ? '' : ask ? tp(`${who()} waits for your answer`, `${who()} 等緊你答`) : !now || wait ? waiting(s, who(), quiet / 1000) : reel.skipped > 0 && reel.t < 1500 ? tp(`Caught up: ${reel.skipped} scenes in one go`, `追返：一次過跳咗 ${reel.skipped} 場`) : caption(now, who(), o.safe, half());
    host.classList.toggle('plain', plain()); host.classList.toggle('asks', !!ask);
    render(html`${plain() ? nothing : html`<canvas aria-hidden="true"></canvas>`}${reel.error || reel.gone ? html`<section class="film-end"><h2>${reel.gone ? tp('This session was deleted.', '呢個工作階段刪咗。') : reel.error}</h2>${btn(tp('Back', '返去'), () => o.back(), { icon: 'arrow_back' })}</section>` : !s ? html`<p class="film-cap" role="status">${tp('Opening the film', '打開緊電影')}</p>` : html`${top(s)}${s.yolo && o.sign ? html`<div class="film-sign">${o.sign(s)}</div>` : nothing}${ending ? nothing : planView(s)}
      ${ask && o.ask ? html`<div class="film-ask">${o.ask(ask, s)}</div>` : ending ? end(s, now!) : plain() && now ? words(now) : nothing}
      ${ending ? nothing : html`<div class="film-cap" role="status" aria-live="polite">${plain() ? nothing : icon(ask ? 'front_hand' : wait ? 'psychology' : ICONS[now?.kind ?? 'think'])}<span>${said}</span>${now && !ask && !wait && o.open && now.ids.length ? btn(tp('Open it', '打開'), () => o.open!(now.ids), { icon: 'arrow_outward', kind: 'tonal' }) : nothing}</div>`}${strip()}`}`, host);
    const c = host.querySelector('canvas'); if (c && !stage) { stage = new Stage(c, look()); }
  }
  host.addEventListener('keydown', keys); draw(); host.focus(); void reel.open(); return film;
}

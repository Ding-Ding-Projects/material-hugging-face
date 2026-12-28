// Brings the parts you can try to life. Everything here is a demo: nothing is sent or downloaded.
import * as L from './live.js';
import { esc } from './ui.js';
export function setup({ t, lang, still, el, wait, cookie, $, $$ }) {
  const F = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)), on = (s, e, f) => $$(s).forEach((x) => x.addEventListener(e, f));
  const press = (list, b) => list.forEach((x) => x.setAttribute('aria-pressed', x === b));
  const words = (s) => (lang === 'yue' ? s.match(/[A-Za-z0-9.\- ]+|[\s\S]/g) : s.match(/\S+\s*/g));

  /* The small app at the top */
  const tabs = $$('[data-app]');
  function tab(id, focus) { tabs.forEach((b) => { const me = b.dataset.app === id; b.setAttribute('aria-selected', me); b.tabIndex = me ? 0 : -1; $('#pane-' + b.dataset.app).hidden = !me; if (me && focus) b.focus({ preventScroll: true }); }); cookie({ chat: 'cookie', find: 'flower', loads: 'sunny' }[id], 45); }
  tabs.forEach((b, i) => { b.addEventListener('click', () => tab(b.dataset.app)); b.addEventListener('keydown', (e) => { const g = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (g) { e.preventDefault(); tab(tabs[(i + g + 3) % 3].dataset.app, true); } }); });
  const loads = L.LOADS(), mods = $('#mods'), list = $('#loads'), mq = $('#mq'), rx = $('.h-rx', mq.parentElement); let pattern = false;
  const drawMods = () => (mods.innerHTML = L.models(t, mq.value, pattern, Object.fromEntries(loads.map((x) => [x.n, 1]))));
  mq.addEventListener('input', drawMods); rx.addEventListener('click', () => { pattern = !pattern; rx.setAttribute('aria-pressed', pattern); drawMods(); mq.focus(); });
  const count = () => { const n = loads.filter((x) => x.at < 100).length, e = $('#load-n'); if (e.textContent !== String(n || '')) { e.textContent = n || ''; if (!still()) e.animate([{ transform: 'scale(1.7)' }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.42,1.67,.21,.9)' }); } };
  function drawLoads(focus) { list.innerHTML = loads.map((x) => L.load(t, x)).join('') || `<li class="h-empty">${esc(t.loadNone)}</li>`; if (focus) ($(`[data-n="${CSS.escape(focus)}"] button`, list) || list).focus({ preventScroll: true }); count(); }
  mods.addEventListener('click', (e) => { const b = e.target.closest('[data-take]'); if (!b || b.getAttribute('aria-disabled')) return; const m = L.MODELS.find((x) => x[0] === b.dataset.take); loads.unshift({ n: m[0], b: m[1], at: 0 }); drawMods(); $(`[data-take="${CSS.escape(m[0])}"]`, mods)?.focus({ preventScroll: true }); drawLoads(); cookie('burst', 60); setTimeout(() => cookie('flower', 30), 700); });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-load]'); if (!b) return; const n = b.closest('li').dataset.n, x = loads.find((k) => k.n === n); if (b.dataset.load === 'clear') { loads.splice(loads.indexOf(x), 1); drawMods(); drawLoads(); (list.querySelector('button') || list).focus({ preventScroll: true }); } else { x.stop = !x.stop; drawLoads(n); } });
  function step() {
    for (const x of loads) {
      if (x.stop || x.at >= 100) continue;
      x.at = Math.min(100, x.at + 2.4 / Math.sqrt(x.b + .6)); const li = $(`[data-n="${CSS.escape(x.n)}"]`, list); if (!li) continue;
      if (x.at >= 100) { const f = document.activeElement?.closest('li') === li; drawLoads(f ? x.n : 0); setTimeout(() => { x.ok = true; const s = $(`[data-n="${CSS.escape(x.n)}"] .s`, list); if (s) s.textContent = t.ready; }, 1200); continue; }
      const p = $('.h-prog', li); p.style.setProperty('--v', x.at + '%'); p.setAttribute('aria-valuenow', Math.round(x.at)); $('.g', li).textContent = F(t.doneOf, { a: (L.size(x.b) * x.at / 100).toFixed(1), b: L.size(x.b) });
    }
  }
  let clock; new IntersectionObserver(([e]) => { clearInterval(clock); if (e.isIntersecting) clock = setInterval(step, 300); }).observe($('#app'));

  /* Several models, one question */
  const go = $('#cmp-go'), boxes = $$('#cmp .h-cmp-a'); let asking = 0;
  go.addEventListener('click', async () => {
    const id = ++asking; if (still()) return boxes.forEach((b, i) => { $('p', b).textContent = t.cmp[i].a; });
    boxes.forEach((b) => { b.classList.add('busy'); $('p', b).innerHTML = '<span class="h-wait"><i></i><i></i><i></i></span>'; });
    await Promise.all(boxes.map(async (b, i) => { const p = $('p', b); await wait([350, 700, 1200][i]); if (id !== asking) return; p.textContent = ''; for (const w of words(t.cmp[i].a)) { if (id !== asking) return; const s = document.createElement('span'); s.className = 'w'; s.textContent = w; p.append(s); await wait([45, 62, 80][i]); } p.textContent = t.cmp[i].a; b.classList.remove('busy'); }));
  });

  /* Will it fit */
  const mem = $('#mem'), tank = $('#tank'), S = { b: 8, bits: 4, have: 16 }, fillRange = (r) => r.style.setProperty('--at', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');
  const billion = (n) => (lang === 'yue' ? `${n * 10} 億` : F(t.memB, { n }));
  function fit() { S.b = L.SIZES[mem.value]; const m = L.memory(t, S); fillRange(mem); $('#mem-o').textContent = billion(S.b); mem.setAttribute('aria-valuetext', billion(S.b)); tank.dataset.ok = m.ok; tank.style.setProperty('--v', m.part + '%'); $('b', tank).textContent = m.n + ' GB'; $('#mem-say').textContent = m.text; }
  mem.addEventListener('input', fit); for (const k of ['bits', 'have']) on(`[data-${k}]`, 'click', (e) => { const b = e.currentTarget; S[k] = +b.dataset[k]; press($$(`[data-${k}]`), b); fit(); }); fit();

  /* Rows */
  on('[data-mood]', 'click', (e) => { const b = e.currentTarget, was = b.getAttribute('aria-pressed') === 'true', k = was ? null : b.dataset.mood; $$('[data-mood]').forEach((x) => x.setAttribute('aria-pressed', !was && x === b)); $('#rows').innerHTML = L.rows(t, k); $('#rows').classList.remove('in'); void $('#rows').offsetWidth; $('#rows').classList.add('in'); const n = t.rows.length; $('#rows-n').textContent = k ? F(t.rowSome, { a: t.rows.filter((r) => r[1] === k).length, b: n }) : F(t.rowAll, { n }); });

  /* Training */
  const st = $('#step'); st.addEventListener('input', () => { const x = +st.value; fillRange(st); $('#step-o').textContent = x * 25; st.setAttribute('aria-valuetext', `${t.trnStep} ${x * 25}`); $('#cur').style.transform = `translateX(${L.px(x)}px)`; $('#dot-a').setAttribute('cy', L.py(L.lossA(x))); $('#dot-b').setAttribute('cy', L.py(L.lossB(x))); $('#loss-a').textContent = L.lossA(x).toFixed(2); $('#loss-b').textContent = L.lossB(x).toFixed(2); $('#train-say').textContent = L.learn(t, x); });

  /* Spaces */
  on('[data-space]', 'click', async (e) => { const b = e.currentTarget, s = $('small', b), n = $('b', b).textContent; if (b.getAttribute('aria-disabled')) return; b.setAttribute('aria-disabled', 'true'); b.classList.add('wake'); s.textContent = t.spcStart; await wait(still() ? 200 : 1500); b.classList.remove('wake'); b.classList.add('on'); s.textContent = t.spcRun; b.setAttribute('aria-label', `${n}, ${t.spcRun}`); });

  /* A picture */
  let n = 3; $('#pic-go').addEventListener('click', () => { const p = $('#pic'); p.innerHTML = L.picture(++n); if (!still()) $$('g', p).forEach((g, i) => g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: i * 55, fill: 'backwards' })); });

  /* The price */
  const hours = $('#hours'); hours.addEventListener('input', () => { const h = +hours.value, c = L.pay(h); fillRange(hours); $('#hours-o').textContent = F(t.payHour, { n: h }); $('#pay-n').textContent = '$' + c; $('#pay-say').textContent = F(t.payAsk, { h, n: c }); });

  /* Connecting an app */
  let to = 'Claude', live = false, run = 0; const cg = $('#con-go'), flow = $('#flow'), steps = $$('#con-steps li'), label = (x) => ($('span', cg).textContent = x);
  const off = (say) => { run++; live = false; flow.className = 'h-flow'; steps.forEach((x) => (x.className = '')); label(t.conGo); $('#con-say').textContent = say; };
  on('[data-con]', 'click', (e) => { to = e.currentTarget.dataset.con; press($$('[data-con]'), e.currentTarget); $('#con-to').textContent = to; off(t.conNote); });
  cg.addEventListener('click', async () => { if (live) return off(t.conOff); const id = ++run; live = true; label(t.conBack); flow.classList.add('go'); for (const x of steps) { x.className = 'now'; await wait(still() ? 60 : 750); if (id !== run) return; x.className = 'ok'; } flow.classList.add('on'); $('#con-say').textContent = F(t.conDone, { n: to }); });

  /* Colours and corners */
  const mine = $('#try-look'); on('[data-seed]', 'click', (e) => { const b = e.currentTarget, c = L.SEEDS[b.dataset.seed]; press($$('[data-seed]'), b); ['--k', '--onk', '--kc', '--onkc'].forEach((v, i) => mine.style.setProperty(v, c[i])); });
  on('[data-corner]', 'click', (e) => { const b = e.currentTarget; press($$('[data-corner]'), b); mine.style.setProperty('--round', b.dataset.corner === 'round' ? 1 : .2); });
}

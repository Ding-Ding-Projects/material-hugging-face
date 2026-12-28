// The parts you can try. The build draws them, and try.js brings them to life.
import { esc, icon, badge, findbox, match, outline, points as SH } from './ui.js';
const F = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
export const MODELS = [
  ['Qwen/Qwen3-8B', 8.2, 'chat'], ['google/gemma-3-12b-it', 12.2, 'see'], ['HuggingFaceTB/SmolLM2-1.7B-Instruct', 1.7, 'chat'], ['openai/whisper-large-v3', 1.5, 'speech'],
  ['stabilityai/stable-diffusion-xl-base-1.0', 3.5, 'paint'], ['mistralai/Mistral-7B-Instruct-v0.3', 7.2, 'chat'], ['BAAI/bge-m3', .6, 'find'], ['microsoft/phi-4', 14.7, 'chat'],
];
const LOOK = { chat: ['cookie', 'var(--pc)', 'var(--onpc)', 'chat'], see: ['flower', 'var(--gr)', 'var(--ongr)', 'eye'], speech: ['sunny', 'var(--pk)', 'var(--onpk)', 'mic'], find: ['gem', 'var(--sc)', 'var(--onsc)', 'search'], paint: ['clover', 'var(--sun)', 'var(--onsun)', 'palette'] };
export const size = (b) => Math.round(b * 20) / 10;
const short = (n) => n.split('/')[1];
export function models(t, q = '', rx = false, got = {}) {
  const m = match(q, rx), hit = MODELS.filter(([n, , k]) => m.ok(`${n} ${t.kinds[k]}`));
  if (m.bad) return `<li class="h-empty">${esc(t.badRegex)}</li>`;
  return hit.map(([n, b, k]) => `<li class="h-mod">${badge(...LOOK[k])}<div><b><span>${esc(n.split('/')[0])}/</span><wbr>${esc(short(n))}</b><small>${esc(t.kinds[k])}, ${esc(F(t.gb, { n: size(b) }))}</small></div><button type="button" class="h-ib h-take" data-take="${esc(n)}"${got[n] ? ' aria-disabled="true"' : ''} aria-label="${esc(F(t.dlThis, { n: short(n) }))}">${icon(got[n] ? 'check' : 'down')}</button></li>`).join('') || `<li class="h-empty">${esc(t.findNone)}</li>`;
}
const wave = `<svg viewBox="0 0 960 12" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6${'q6 -8 12 0t12 0'.repeat(40)}"></path></svg>`;
export function load(t, x) {
  const n = short(x.n), full = size(x.b), say = x.at >= 100 ? (x.ok ? t.ready : t.checking) : x.stop ? t.paused : t.loading;
  return `<li class="h-load${x.at >= 100 ? ' full' : ''}${x.stop ? ' stop' : ''}" data-n="${esc(x.n)}"><div class="h-load-t"><b>${esc(n)}</b><small><span class="s">${esc(say)}</span>, <span class="g">${esc(F(t.doneOf, { a: (full * x.at / 100).toFixed(1), b: full }))}</span></small></div><button type="button" class="h-ib" data-load="${x.at >= 100 ? 'clear' : x.stop ? 'resume' : 'pause'}" aria-label="${esc(F(x.at >= 100 ? t.clear : x.stop ? t.resume : t.pause, { n }))}">${icon(x.at >= 100 ? 'close' : x.stop ? 'play' : 'pause')}</button><div class="h-prog" role="progressbar" aria-label="${esc(n)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(x.at)}" style="--v:${x.at}%"><i>${wave}</i></div></li>`;
}
export const LOADS = () => [{ n: 'Qwen/Qwen3-8B', b: 8.2, at: 62 }, { n: 'openai/whisper-large-v3', b: 1.5, at: 24 }, { n: 'BAAI/bge-m3', b: .6, at: 100, ok: true }];
export function app(t, o, chat) {
  const at = o.tab || 'chat', tab = (id, ic, n, b = '') => `<button type="button" role="tab" id="app-${id}" data-app="${id}" aria-controls="pane-${id}" aria-selected="${at === id}"${at === id ? '' : ' tabindex="-1"'}>${icon(ic)}<span>${esc(n)}</span>${b}</button>`;
  const pane = (id, x) => `<div class="h-pane" role="tabpanel" id="pane-${id}" aria-labelledby="app-${id}"${at === id ? '' : ' hidden'}>${x}</div>`, loads = o.loads || LOADS();
  return `<div class="h-app" id="app"><div class="h-app-top"><div class="h-app-tabs" role="tablist" aria-label="${esc(t.tryLabel)}">${tab('chat', 'chat', t.tryChat)}${tab('find', 'search', t.tryFind)}${tab('loads', 'down', t.tryLoads, `<em id="load-n">${loads.filter((x) => x.at < 100).length || ''}</em>`)}</div><span class="h-tag">${esc(t.tryTag)}</span></div>
${pane('chat', chat)}${pane('find', `${findbox(t, { id: 'mq', hint: t.findHint, q: o.mq })}<ul class="h-mods" id="mods" tabindex="0" aria-label="${esc(t.tryFind)}">${models(t, o.mq, false, Object.fromEntries(loads.map((x) => [x.n, 1])))}</ul><p class="h-hint">${esc(t.findNote)}</p>`)}${pane('loads', `<ul class="h-loads" id="loads" tabindex="0" aria-label="${esc(t.tryLoads)}">${loads.map((x) => load(t, x)).join('')}</ul><p class="h-hint">${esc(t.loadNote)}</p>`)}</div>`;
}

const seg = (name, label, list, at) => `<div class="h-ctl"><span class="h-ctl-l" id="l-${name}">${esc(label)}</span><div class="h-seg" role="group" aria-labelledby="l-${name}">${list.map(([v, n]) => `<button type="button" data-${name}="${v}" aria-pressed="${String(v) === String(at)}">${esc(n)}</button>`).join('')}</div></div>`;
const range = (id, label, min, max, v, out) => `<div class="h-ctl"><label class="h-ctl-l" for="${id}">${esc(label)}<output id="${id}-o" for="${id}">${esc(out)}</output></label><input class="h-range" type="range" id="${id}" min="${min}" max="${max}" value="${v}" style="--at:${((v - min) / (max - min)) * 100}%"></div>`;
export const SIZES = [1, 2, 3, 4, 7, 8, 12, 14, 24, 32, 70];
export const need = (b, bits) => Math.max(1, Math.round(b * bits / 8 * 1.17));
export function memory(t, s = { b: 8, bits: 4, have: 16 }) { const n = need(s.b, s.bits), left = s.have - n; return { n, ok: left >= 0, text: left >= 0 ? F(t.memFit, { a: n, b: left }) : F(t.memNo, { a: n, b: -left }), part: Math.min(100, n / s.have * 100) }; }
// The two curves of the training example. x runs from 0 to 40.
export const lossA = (x) => .28 + 2.1 * Math.exp(-x / 8) + .05 * Math.sin(x * 1.7) * Math.exp(-x / 26), lossB = (x) => .62 + 1.9 * Math.exp(-x / 7) + (x > 22 ? ((x - 22) / 18) ** 2 * .62 : 0) + .03 * Math.sin(x * 1.1);
export const best = () => { let k = 0; for (let x = 0; x <= 40; x++) if (lossB(x) < lossB(k)) k = x; return k; };
export const px = (x) => 10 + x * 14.5, py = (y) => 210 - y * 76;
const line = (f) => Array.from({ length: 81 }, (_, i) => `${i ? 'L' : 'M'}${px(i / 2).toFixed(1)} ${py(f(i / 2)).toFixed(1)}`).join('');
export const learn = (t, x) => (x < best() - 3 ? t.trnEarly : x <= best() + 3 ? t.trnBest : t.trnLate);
export function rows(t, only) { return t.rows.filter(([, m]) => !only || m === only).slice(0, 5).map(([x, m]) => `<tr><td>${esc(x)}</td><td><span class="h-mood ${m}">${esc(t.moods[m])}</span></td></tr>`).join(''); }
// A picture out of shapes. The number decides which one.
export function picture(n) {
  let s = n * 9301 + 49297; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280), P = [['#0053df', '#ffcd68', '#ffd8e6', '#cde5ff', '#ff7a5c'], ['#12603a', '#c4f0ca', '#ffcd68', '#faf8ff', '#0053df'], ['#6f2a4a', '#ff9dc0', '#ffcd68', '#b4c5ff', '#ffe9c2'], ['#23496a', '#cde5ff', '#ffcd68', '#ff7a5c', '#c4f0ca']][n % 4], S = ['cookie', 'clover', 'sunny', 'flower', 'gem', 'puffy', 'circle', 'burst'];
  let g = `<rect width="400" height="260" fill="${P[0]}"/>`;
  const put = (sh, c, x, y, k, a) => `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${a.toFixed(0)}) scale(${k.toFixed(2)}) translate(-50 -50)"><path d="${outline(SH(sh))}" fill="${c}"/></g>`;
  g += put('circle', P[2], 60 + r() * 280, 50 + r() * 40, .9 + r() * .5, 0);
  for (let i = 0; i < 5; i++) g += put(S[Math.floor(r() * 8)], P[1 + ((i + n) % 4)], i * 95 + r() * 40, 210 + r() * 40, 1.5 + r() * .9, r() * 90);
  for (let i = 0; i < 4; i++) g += put(S[Math.floor(r() * 8)], P[1 + Math.floor(r() * 4)], 30 + r() * 340, 30 + r() * 110, .25 + r() * .35, r() * 90);
  return g;
}
export const pay = (h) => (h * .6).toFixed(2);
export const SEEDS = [['#0053df', '#ffffff', '#d9e0ff', '#002572'], ['#12703f', '#ffffff', '#c4f0ca', '#00391a'], ['#7b3f8f', '#ffffff', '#f4d9ff', '#3a0a4c'], ['#b3402a', '#ffffff', '#ffdad2', '#430a00'], ['#775a00', '#ffffff', '#ffdf96', '#251a00']];
export const TOOLS = [['Converter', 'swap', 'cookie', 0], ['Base64', 'code', 'gem', 1], ['Quicktype', 'data', 'flower', 2], ['ApiMachine', 'send', 'sunny', 3], ['WebAppMaker', 'globe', 'clover', 0], ['InstallerMaker', 'box', 'puffy', 1], ['VirtualDisks', 'disc', 'cookie', 2], ['Minecraft', 'cube', 'gem', 3], ['OllamaSuite', 'local', 'flower', 0], ['Drawing', 'edit', 'sunny', 1], ['Authenticator', 'lock', 'clover', 2], ['Writer', 'words', 'puffy', 3]];
const INK = [['var(--pc)', 'var(--onpc)'], ['var(--gr)', 'var(--ongr)'], ['var(--pk)', 'var(--onpk)'], ['var(--sun)', 'var(--onsun)']];
const SPACE = [['flower', '#ff9dc0', 'pic', 1], ['sunny', '#ffcd68', 'tune', 0], ['clover', '#8fd8a4', 'eye', 1], ['gem', '#9db4ff', 'edit', 1], ['puffy', '#ffb59d', 'paper', 0], ['cookie', '#cfc2ff', 'puzzle', 1]];
export function areas(t, o) {
  const open = (id, n) => `<a class="h-ib h-see" href="${o.designs}app/${id}.html" data-open="app/${id}" aria-label="${esc(F(t.seeDesign, { n }))}">${icon('arrow_ne')}</a>`;
  const tile = (id, cls, h, p, inner, d) => `<section class="h-tile ${cls}" id="try-${id}"><div class="h-tile-h"><h3 class="h-h3">${esc(h)}</h3>${d ? open(d, h) : ''}</div><p class="h-tile-p">${esc(p)}</p>${inner}</section>`;
  const m = memory(t), b = best(), cnt = (k) => t.rows.filter((r) => r[1] === k).length;
  return `<section class="h-areas" id="try"><div class="h-wrap"><h2 class="h-h2">${esc(t.areaH)}</h2><p class="h-sub">${esc(t.areaP)}</p><div class="h-bento">
${tile('compare', 'w7 t-blue', t.cmpH, t.cmpP, `<div class="h-cmp-q"><p class="h-msg h-me">${esc(t.cmpQ)}</p></div><div class="h-cmp" id="cmp">${t.cmp.map((x) => `<div class="h-cmp-a"><b>${esc(x.n)} <small>${esc(x.s)}</small></b><p>${esc(x.a)}</p></div>`).join('')}</div><div class="h-row"><button type="button" class="h-btn h-pri" id="cmp-go">${icon('split')}<span>${esc(t.cmpGo)}</span></button><small>${esc(t.cmpNote)}</small></div>`, 'ChatCompare')}
${tile('memory', 'w5 t-sun', t.memH, t.memP, `<div class="h-tank" id="tank" data-ok="${m.ok}" style="--v:${m.part}%"><i></i><b>${m.n} GB</b></div><p class="h-say" id="mem-say" role="status">${esc(m.text)}</p>${range('mem', t.memSize, 0, SIZES.length - 1, 5, o.tag === 'en' ? F(t.memB, { n: 8 }) : '80 億')}${seg('bits', t.memBits, [4, 8, 16].map((n) => [n, F(t.memBit, { n })]), 4)}${seg('have', t.memHave, [8, 16, 24, 32, 64].map((n) => [n, String(n)]), 16)}<small class="h-foot-n">${esc(t.memNote)}</small>`, 'LocalRun')}
${tile('rows', 'w5 t-low', t.rowH, t.rowP, `<div class="h-hist" role="group" aria-label="${esc(t.rowMood)}">${['good', 'ok', 'bad'].map((k) => `<button type="button" class="${k}" data-mood="${k}" aria-pressed="false"><i style="height:${cnt(k) * 22}px"></i><b>${cnt(k)}</b><span>${esc(t.moods[k])}</span></button>`).join('')}</div><table class="h-table"><thead><tr><th scope="col">${esc(t.rowText)}</th><th scope="col">${esc(t.rowMood)}</th></tr></thead><tbody id="rows">${rows(t)}</tbody></table><small id="rows-n" role="status">${esc(F(t.rowAll, { n: t.rows.length }))}</small>`, 'DataStudio')}
${tile('train', 'w7 t-ink', t.trnH, t.trnP, `<svg class="h-curve" viewBox="0 0 600 230" aria-hidden="true"><g class="grid">${[.5, 1, 1.5, 2, 2.5].map((y) => `<path d="M10 ${py(y)}H590"></path>`).join('')}</g><path class="a" d="${line(lossA)}"></path><path class="b" d="${line(lossB)}"></path><g id="cur" style="transform:translateX(${px(b)}px)"><path class="now" d="M0 8V216"></path><circle class="a" id="dot-a" r="8" cy="${py(lossA(b)).toFixed(1)}"></circle><circle class="b" id="dot-b" r="8" cy="${py(lossB(b)).toFixed(1)}"></circle></g></svg><p class="h-legend"><span class="a">${esc(t.trnLoss)} <b id="loss-a">${lossA(b).toFixed(2)}</b></span><span class="b">${esc(t.trnTest)} <b id="loss-b">${lossB(b).toFixed(2)}</b></span></p>${range('step', t.trnSlide, 0, 40, b, String(b * 25))}<p class="h-say" id="train-say" role="status">${esc(learn(t, b))}</p>`, 'Runs')}
${tile('spaces', 'w4 t-pink', t.spcH, t.spcP, `<div class="h-spaces">${t.spaces.map((n, i) => { const [s, c, ic, on] = SPACE[i]; return `<button type="button" class="h-space${on ? ' on' : ''}" data-space${on ? ' aria-disabled="true"' : ''} aria-label="${esc(on ? `${n}, ${t.spcRun}` : F(t.spcOpen, { n }))}">${badge(s, c, '#1d1420', ic)}<b>${esc(n)}</b><small>${esc(on ? t.spcRun : t.spcSleep)}</small></button>`; }).join('')}</div>`, 'SpacesGallery')}
${tile('picture', 'w4 t-sky', t.picH, t.picP, `<svg class="h-pic" id="pic" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(t.picAlt)}">${picture(3)}</svg><div class="h-row"><button type="button" class="h-btn h-pri" id="pic-go">${icon('spark')}<span>${esc(t.picGo)}</span></button><small>${esc(t.picNote)}</small></div>`, 'MediaStudio')}
${tile('price', 'w4 t-green', t.payH, t.payP, `<div class="h-price"><b id="pay-n">$${pay(4)}</b><small>${esc(F(t.payEach, { n: '0.60' }))}</small></div>${range('hours', t.payHours, 1, 24, 4, F(t.payHour, { n: 4 }))}<p class="h-say" id="pay-say" role="status">${esc(F(t.payAsk, { h: 4, n: pay(4) }))}</p>`, 'JobNew')}
${tile('connect', 'w7 t-low', t.conH, t.conP, `<div class="h-flow" id="flow"><div>${badge('flower', 'var(--gr)', 'var(--ongr)', 'cube')}<span>${esc(t.conModel)}</span></div><i></i><div>${badge('cookie', 'var(--sun)', 'var(--onsun)', 'swap')}<span>${esc(t.conApp)}</span></div><i></i><div>${badge('sunny', 'var(--pc)', 'var(--onpc)', 'term')}<span id="con-to">Claude</span></div></div><ol class="h-ticks" id="con-steps">${t.conSteps.map((x) => `<li><i>${icon('check')}</i><span>${esc(x)}</span></li>`).join('')}</ol><div class="h-row">${seg('con', t.conPick, [['Claude', 'Claude'], ['Codex', 'Codex']], 'Claude')}<button type="button" class="h-btn h-pri" id="con-go">${icon('hook')}<span>${esc(t.conGo)}</span></button></div><p class="h-say" id="con-say" role="status">${esc(t.conNote)}</p>`)}
${tile('look', 'w5 t-mine', t.lookH, t.lookP, `<div class="h-mine" aria-hidden="true"><b>${esc(t.lookHi)}</b><p><i></i><i></i></p><div><span>${esc(t.lookOne)}</span><span>${esc(t.lookTwo)}</span></div></div><div class="h-ctl"><span class="h-ctl-l" id="l-seed">${esc(t.lookPick)}</span><div class="h-seeds" role="group" aria-labelledby="l-seed">${SEEDS.map(([c], i) => `<button type="button" data-seed="${i}" aria-pressed="${i === 0}" aria-label="${esc(t.looks[i])}" style="--c:${c}">${icon('check')}</button>`).join('')}</div></div>${seg('corner', t.lookCorner, [['round', t.lookRound], ['square', t.lookSquare]], 'round')}`, 'Appearance')}
${tile('tools', 'w12 t-c2', t.toolH, t.toolP, `<ul class="h-toolbox">${TOOLS.map(([id, ic, s, c]) => `<li><a href="${o.designs}app/${id}.html" data-open="app/${id}">${badge(s, ...INK[c], ic)}<span><b>${esc(t.tools[id][0])}</b><small>${esc(t.tools[id][1])}</small></span></a></li>`).join('')}</ul>`)}
</div></div></section>`;
}
export function start(t) {
  const art = [badge('cookie', 'var(--sun)', 'var(--onsun)', 'down'), badge('flower', 'var(--gr)', 'var(--ongr)', 'search'), badge('sunny', 'var(--pc)', 'var(--onpc)', 'key')];
  return `<section class="h-start" id="start"><div class="h-wrap"><h2 class="h-h2">${esc(t.startH)}</h2><ol class="h-steps">${t.starts.map(([h, p], i) => `<li>${art[i]}<h3 class="h-h3">${esc(h)}</h3><p>${esc(p)}</p></li>`).join('')}</ol></div></section>`;
}

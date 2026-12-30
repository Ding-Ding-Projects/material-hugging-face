// "AI plan": a pretend subscription of the person's own, so that models on this computer leave its processor and
// graphics card some rest. The meters, the choice of a plan, what the same use would have cost, and play credits.
import { nothing, TemplateResult } from 'lit';
import { askBridge, canAct, WHY_NO_BRIDGE } from '../bridge';
import { btn, icon, plain, progress, select, slider, textField, toggle } from '../c';
import { exportData } from '../exports';
import { tp } from '../i18n';
import { errorView, redraw } from '../load';
import { filterBy, newSearch, searchBox } from '../regex/search-box';
import { confirm, toast } from '../ui';
import { card, empty } from '../views/parts';
import { html } from '../words';
import { at, count, repoHref } from './format';
import { aiPlan, heldWords, lasting, lookAtPlan, moment, PARTS, type Plan, planDo, planName, type Price, type Span, spanName, type Spent, type Use } from './plan-state';

let error: Error | undefined, amount = '', all: Price[] | undefined, find = newSearch(), shown = 20;
let ticking: ReturnType<typeof setInterval> | undefined;
const say = (p: Promise<unknown>) => void p.catch((e: Error) => toast(e.message, { tone: 'error' }));
export const money = (n: number): string => (n === 0 ? '$0' : n < 0.01 ? `$${n.toFixed(5).replace(/0+$/, '')}` : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 })}`);
/** Seconds of full work, said short. */
const brief = (s: number) => (s < 90 ? tp(`${Math.round(s)} s`, `${Math.round(s)} 秒`) : lasting(s / 60));
const date = (n: number) => new Date(n).toLocaleDateString(tp('en-GB', 'zh-HK'), { day: 'numeric', month: 'long', year: 'numeric' });

function meter(p: Plan, span: Span): TemplateResult {
  const m = p[span], ends = m.ends, left = ends ? (ends - Date.now()) / 60_000 : 0;
  return html`<section class="p-meter" aria-label=${spanName(span)}><header><h3>${span === 'five' ? tp('5-hour meter', '5 個鐘錶') : tp('Weekly meter', '每週錶')}</h3><p id=${`plan-${span}-reset`}>${ends && (span === 'week' || m.cpu + m.gpu > 0) ? tp(`Resets ${span === 'five' ? 'at ' : ''}${moment(ends)}, in ${left > 2880 ? `${Math.round(left / 1440)} days` : lasting(left)}`, `${moment(ends)} 重新計，仲有 ${left > 2880 ? `${Math.round(left / 1440)} 日` : lasting(left)}`) : tp('Starts with the next work', '下次開工先開始計')}</p></header>
    ${PARTS.map(([part, name, i]) => { if (part === 'gpu' && !p.card) return nothing; const used = m[part] / 60, most = p.limits?.[span][part], share = most ? Math.min(1, used / most) : 0, state = share >= 1 ? 'full' : share >= 0.8 ? 'near' : '';
      return html`<div class="p-line ${state}">${plain() ? nothing : icon(i)}<div><div class="row sb"><span>${name()}</span><strong>${most ? share >= 1 ? tp('Used up', '用晒') : tp(`${lasting(most - used)} left`, `仲有 ${lasting(most - used)}`) : lasting(used)}</strong></div>
        ${most ? html`<div class="h-bar" role="meter" aria-label=${`${spanName(span)}: ${name()}`} aria-valuemin="0" aria-valuemax=${most} aria-valuenow=${Math.min(most, Math.round(used))} aria-valuetext=${`${lasting(used)} / ${lasting(most)}`}><i style=${`width:${Math.max(share ? 2 : 0, share * 100)}%`}></i></div><small>${tp(`${lasting(used)} of ${lasting(most)} used`, `用咗 ${lasting(used)}，上限 ${lasting(most)}`)}</small>` : html`<small>${tp('Counted, not held back', '有計，但唔會擋')}</small>`}</div></div>`; })}</section>`;
}

function meters(p: Plan): TemplateResult {
  const w = p.working[0];
  return html`<section class="card h-warm p-top"><div class="row sb wrap"><h2>${icon('timer')}${p.plan ? tp(`Your plan: ${planName(p.plan)}`, `你嘅計劃：${planName(p.plan)}`) : tp('No limit is set', '未定上限')}</h2>${w ? html`<span role="status">${tp(`Working now: ${w.name}`, `做緊：${w.name}`)}</span>` : html`<span>${p.card ? tp('Processor and graphics card are resting', '處理器同顯示卡抖緊') : tp('The processor is resting', '處理器抖緊')}</span>`}</div>
    ${p.pass ? html`<p role="status" id="plan-pass">${icon('more_time')} ${tp(`You gave it more time, until ${moment(p.pass)}.`, `你俾多咗啲時間，到 ${moment(p.pass)}。`)}</p>` : p.held ? html`<div class="p-held" role="alert" id="plan-held"><p><strong>${heldWords(p.held)}</strong></p><p>${p.held.why === 'credits' ? tp('New work with models on this computer waits until you add some below, or switch the credits off.', '呢部電腦嘅模型要等你喺下面加返點數，或者熄咗點數，先開新工。') : tp('New work with models on this computer waits until then. Nothing is lost, and models at Hugging Face still answer.', '呢部電腦嘅模型要等到嗰陣先開新工。冇嘢會唔見，Hugging Face 嘅模型照樣答到你。')}</p><div class="row wrap">${btn(tp('15 minutes more', '俾多 15 分鐘'), () => say(planDo('pass', { minutes: 15 })), { kind: 'tonal', icon: 'more_time' })}</div></div>` : nothing}
    <div class="p-two">${meter(p, 'five')}${meter(p, 'week')}</div></section>`;
}

const ABOUT: Record<string, () => string> = {
  '': () => tp('The meters count, and nothing ever waits.', '照計，但咩都唔使等。'),
  breeze: () => tp('For a warm room or an older computer. Short chats now and then.', '房熱或者電腦舊啲用。間中傾幾句。'),
  steady: () => tp('For everyday use: a good while of answers, then a rest.', '日常用：答到一段時間，之後抖下。'),
  marathon: () => tp('For long days with large models. Rest only after hours of work.', '成日用大模型嗰啲日子。做幾個鐘先抖。'),
  own: () => tp('Your own numbers for each part.', '每樣自己定幾多。'),
};
function chooser(p: Plan): TemplateResult {
  const own = (span: Span, part: 'cpu' | 'gpu', most: number, step: number) => { const v = p.own[span][part], name = PARTS.find(([x]) => x === part)![1](); return slider(tp(`${name}, ${spanName(span).toLowerCase()}: ${lasting(v)}`, `${name}，${spanName(span)}：${lasting(v)}`), v, step, most, step, (n) => say(planDo('set', { set: { own: { ...p.own, [span]: { ...p.own[span], [part]: n } } } })), `plan-own-${span}-${part}`); };
  return card(html`<h2>${icon('tune')}${tp('Choose a plan', '揀個計劃')}</h2><p class="muted">${tp('Minutes count full work. A part that is half busy for ten minutes counts as five.', '分鐘係計全速做嘢。一樣嘢半速做十分鐘，就計五分鐘。')}</p>
    <div class="p-plans" role="radiogroup" aria-label=${tp('Plan', '計劃')}>${['', 'breeze', 'steady', 'marathon', 'own'].map((id) => { const l = id === 'own' ? p.own : p.plans[id], on = p.plan === id; return html`<button role="radio" aria-checked=${String(on)} class=${on ? 'on' : ''} data-plan=${id || 'none'} @click=${() => say(planDo('set', { set: { plan: id } }))}><strong>${on && !plain() ? icon('check_circle') : nothing}${planName(id)}</strong>${l ? html`<span>${lasting(l.five.gpu === l.five.cpu ? l.five.cpu : Math.max(l.five.cpu, l.five.gpu))} ${tp('in 5 hours', '每 5 個鐘')}</span><span>${lasting(Math.max(l.week.cpu, l.week.gpu))} ${tp('a week', '每週')}</span>` : nothing}<small>${ABOUT[id]()}</small></button>`; })}</div>
    ${p.plan === 'own' ? html`<div class="h-form p-own">${PARTS.map(([part]) => (part === 'gpu' && !p.card ? nothing : html`${own('five', part, 300, 5)}${own('week', part, 6000, 60)}`))}</div>` : nothing}
    <div class="h-form">${select(tp('A week begins', '一個禮拜由幾時計'), String(p.weekDay), [['use', tp('With the first work', '第一次開工')], ...[1, 2, 3, 4, 5, 6, 0].map((d) => [String(d), new Date(2024, 0, 7 + d).toLocaleDateString(tp('en-GB', 'zh-HK'), { weekday: 'long' })] as [string, string])], (v) => say(planDo('set', { set: { weekDay: v === 'use' ? v : Number(v) } })), 'plan-week-day')}
      ${toggle(tp('Let an answer finish at the limit', '到上限都等佢答完'), p.atLimit === 'finish', (v) => say(planDo('set', { set: { atLimit: v ? 'finish' : 'cut' } })), tp('Off, a chat stops at the limit and keeps what it wrote. Training and other long work always finish.', '熄咗，傾偈到上限就停，寫咗嘅會留低。訓練同其他長工一定會做完。'), 'plan-finish')}
      ${toggle(tp('Free the memory at the limit', '到上限就清返記憶體'), p.free, (v) => say(planDo('set', { set: { free: v } })), tp('Takes the model out of memory, so that the computer really rests. It loads again with the next question.', '將模型移出記憶體，部電腦先真係抖到。下次問就會再載入。'), 'plan-free')}</div>`);
}

function counts(): TemplateResult {
  const list = (i: string, title: string, l: string[]) => html`<section><h3 class="row">${icon(i)}<span>${title}</span></h3><ul>${l.map((x) => html`<li>${x}</li>`)}</ul></section>`;
  return card(html`<h2>${icon('rule')}${tp('What counts', '咩會計')}</h2><div class="p-two">${list('computer', tp('Counts, and waits at a limit', '會計，到上限要等'), [tp('Chats with a model on this computer', '同呢部電腦嘅模型傾偈'), tp('Claude and Codex when they use one of these models', 'Claude 同 Codex 用呢啲模型嘅時候'), tp('Training and benchmarks started here', '喺度開嘅訓練同跑分'), tp('Model servers this app started', '呢個程式開嘅模型伺服器')])}${list('cloud', tp('Does not count', '唔計'), [tp('Models, jobs and Spaces at Hugging Face: they run on its computers', 'Hugging Face 嗰邊嘅模型、工作同 Spaces：喺佢哋嘅電腦行'), tp('Downloads, uploads and backups', '下載、上載同備份'), tp('Games and other programs on this computer', '呢部電腦嘅遊戲同其他程式')])}</div>`);
}

function prices(p: Plan): TemplateResult {
  const cell = (name: string, s: Spent, id: string) => html`<div><small>${name}</small><strong id=${id}>${money(s.usd)}</strong><small>${tp(`${count(s.in)} tokens read, ${count(s.out)} written`, `讀咗 ${count(s.in)} 個 token，寫咗 ${count(s.out)} 個`)}</small>${s.bare ? html`<small>${tp(`${count(s.bare)} of them have no price`, `其中 ${count(s.bare)} 個未有價`)}</small>` : nothing}</div>`;
  if (p.unpriced.length && !all) { all = []; void askBridge({ op: 'plan-prices' } as any).then((r) => { if (r.ok) { all = JSON.parse(r.output).list.map((x: any) => ({ ...x, model: x.id })); redraw(); } }); }
  return card(html`<h2>${icon('sell')}${tp('What a paid API would have charged', '如果用收費 API 要幾多')}</h2><p>${tp('An estimate for the same tokens. Nobody is charged.', '同一堆 token 嘅估算，冇人會收你錢。')}</p>
    <div class="p-sums">${cell(tp('These 5 hours', '呢 5 個鐘'), p.five.spent, 'plan-usd-five')}${cell(tp('This week', '呢個禮拜'), p.week.spent, 'plan-usd-week')}${cell(tp('Overall', '總共'), p.all, 'plan-usd-all')}</div>
    <p class="muted" id="plan-source">${p.prices.at ? tp(`Prices: Hugging Face's own published list, ${count(p.prices.count)} ${p.prices.count === 1 ? 'model' : 'models'}, read on ${date(p.prices.at)}.`, `價錢：Hugging Face 自己公佈嘅價目表，${p.prices.count} 個模型，${date(p.prices.at)} 讀。`) : tp("Hugging Face's price list could not be read yet, so there is no amount. It is tried again by itself.", '暫時讀唔到 Hugging Face 嘅價目表，所以未有銀碼。會自動再試。')}</p>
    <div class="h-form">${select(tp('When several providers sell a model', '一個模型有幾間賣嘅時候'), p.offer, [['cheapest', tp('Use the lowest price', '用最平嗰間')], ['dearest', tp('Use the highest price', '用最貴嗰間')]], (v) => say(planDo('set', { set: { offer: v } })), 'plan-offer')}
    ${p.unpriced.map((u) => html`<div class="p-bare"><p>${tp(`${u.name.split('/').pop()} is not sold there. Choose one to compare it with.`, `嗰度冇賣 ${u.name.split('/').pop()}，揀一個嚟比較。`)}</p>${select(tp('Compare with', '同邊個比'), '', [['', tp('No comparison', '唔比較')], ...(all ?? []).map((m) => [m.model, `${m.model}, ${money(m.in)} / ${money(m.out)}`] as [string, string])], (v) => say(planDo('set', { set: { compare: { family: u.family, id: v } } })), `plan-compare-${u.family}`)}</div>`)}
    ${Object.entries(p.compare).map(([family, id]) => html`<p class="row wrap"><span class="f1">${tp(`${family} is reckoned as ${id}`, `${family} 當 ${id} 咁計`)}</span>${btn(tp('Stop comparing', '唔再比較'), () => say(planDo('set', { set: { compare: { family } } })), { kind: 'text' })}</p>`)}</div>`);
}

function credits(p: Plan): TemplateResult {
  const c = p.credits, n = Number(amount), good = amount.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 1e6;
  return card(html`<h2>${icon('toys')}${tp('Play credits', '玩具點數')}</h2><p>${tp('Pretend money. There is nothing to buy, no card and no payment, and your real Hugging Face credits are never touched.', '假錢嚟。冇嘢要買，唔使卡、唔使俾錢，亦都唔會掂你真嘅 Hugging Face 點數。')}</p>
    ${toggle(tp('Use play credits', '用玩具點數'), c.on, (v) => say(planDo('set', { set: { credits: { on: v } } })), tp('Each answer takes off what it would have cost. At zero, models on this computer wait until you top up.', '每個答案扣返佢本來要收嘅錢。去到零，呢部電腦嘅模型就等你加返。'), 'plan-credits')}
    ${c.on ? html`<p class="h-big" id="plan-balance">${money(c.balance)} <small>${tp('play credits left', '玩具點數剩低')}</small></p>
      <div class="row wrap">${[5, 20, 100].map((x) => btn(`+ $${x}`, () => say(planDo('top', { usd: x })), { kind: 'tonal' }))}</div>
      <div class="row wrap p-set">${textField(tp('Another amount', '其他數目'), amount, (v) => { amount = v; redraw(); }, { id: 'plan-amount' })}${btn(tp('Add', '加'), () => { say(planDo('top', { usd: n })); amount = ''; }, { kind: 'text', disabled: !good, why: tp('Write a number from 0 to 1,000,000 first.', '先寫個 0 至 1,000,000 嘅數。') })}${btn(tp('Set to this', '改做呢個數'), () => { say(planDo('top', { to: n })); amount = ''; }, { kind: 'text', disabled: !good })}</div>
      ${toggle(tp('Credits may carry on past a limit', '有點數就可以過上限'), c.over, (v) => say(planDo('set', { set: { credits: { over: v } } })), tp('Then a full meter does not stop you as long as there are credits.', '咁樣錶滿咗都唔會停，直到點數用晒。'), 'plan-over')}` : nothing}`);
}

const KIND: Record<Use['kind'], () => string> = { chat: () => tp('Chat', '傾偈'), app: () => tp('Connected app', '連咗嘅程式'), job: () => tp('Work on this computer', '呢部電腦嘅工作'), server: () => tp('Model server', '模型伺服器') };
function history(p: Plan): TemplateResult {
  type Row = { at: number; use?: Use; top?: { usd: number; set?: boolean } };
  const rows: Row[] = [...p.list.map((use) => ({ at: use.at, use })), ...p.credits.tops.map((top) => ({ at: top.at, top }))].sort((a, b) => b.at - a.at), l = filterBy(find, rows, (r) => (r.use ? `${r.use.name} ${KIND[r.use.kind]()}` : tp('Play credits', '玩具點數')), redraw).items;
  return card(html`<div class="row sb wrap"><h2>${icon('history')}${tp('What was used', '用咗啲咩')}</h2><div class="row wrap">${btn(tp('Export', '匯出'), () => exportData('ai-plan', p.list.map((u) => ({ time: new Date(u.at).toISOString(), kind: u.kind, model: u.model, tokensRead: u.in, tokensWritten: u.out, processorSeconds: u.cpu, cardSeconds: u.gpu, estimate: u.usd ?? '', pricedAs: u.price?.model ?? '', provider: u.price?.provider ?? '', priceRead: u.price ? new Date(u.price.at).toISOString() : '' }))), { kind: 'text', icon: 'download', disabled: !p.list.length, why: tp('Nothing was used yet.', '仲未用過。') })}${btn(tp('Clear the meters', '清零'), async () => { if (await confirm(tp('Clear the meters?', '清零？'), tp('Both meters go back to zero and this list is emptied. Your play credits stay.', '兩個錶都歸零，呢個列表會清空。玩具點數會留低。'), tp('Clear', '清'))) say(planDo('clear')); }, { kind: 'text', icon: 'restart_alt' })}</div></div>
    ${rows.length ? html`${rows.length > 8 ? searchBox({ label: tp('Search what was used', '搵用過嘅嘢'), state: find, onChange: redraw, id: 'plan-search' }) : nothing}<ul class="h-rows small">${l.slice(0, shown).map((r) => (r.top ? html`<li>${icon('toys')}<span class="f1"><strong>${r.top.set ? tp('Play credits set', '改咗玩具點數') : tp('Play credits added', '加咗玩具點數')}</strong><small>${moment(r.at)}</small></span><strong>${r.top.set ? '' : '+ '}${money(r.top.usd)}</strong></li>`
      : html`<li>${icon(r.use!.kind === 'chat' ? 'chat' : r.use!.kind === 'app' ? 'hub' : 'memory')}<span class="f1"><strong data-user-text>${r.use!.name.split('/').pop()}</strong><small>${KIND[r.use!.kind]()}, ${moment(r.at)}, ${tp(`processor ${brief(r.use!.cpu)}`, `處理器 ${brief(r.use!.cpu)}`)}${p.card ? tp(`, card ${brief(r.use!.gpu)}`, `，顯示卡 ${brief(r.use!.gpu)}`) : ''}</small>${r.use!.price ? html`<small>${r.use!.price.compared ? tp('Compared with', '同佢比較') : tp('Priced as', '當佢咁計')} <a href=${repoHref('model', r.use!.price.model)}>${r.use!.price.model}</a> ${tp(`at ${r.use!.price.provider}: ${money(r.use!.price.in)} read, ${money(r.use!.price.out)} written for a million tokens`, `喺 ${r.use!.price.provider}：每一百萬個 token，讀 ${money(r.use!.price.in)}，寫 ${money(r.use!.price.out)}`)}</small>` : nothing}</span><strong>${r.use!.usd === undefined ? (r.use!.in + r.use!.out ? tp('No price', '未有價') : '') : r.use!.in + r.use!.out ? money(r.use!.usd) : ''}</strong></li>`))}</ul>${l.length > shown ? btn(tp('Show more', '睇多啲'), () => { shown += 40; redraw(); }, { kind: 'text' }) : nothing}` : html`<p class="muted">${tp('Nothing yet. Ask a model on this computer something and it shows here.', '仲未有。問下呢部電腦嘅模型，就會喺度見到。')}</p>`}`);
}

export function aiPlanView(): TemplateResult {
  if (!canAct()) return empty(WHY_NO_BRIDGE, 'desktop_windows');
  lookAtPlan(1900); const p = aiPlan();
  if (!p) { if (!error) queueMicrotask(() => { if (!aiPlan()) void planDo('now').then(() => { error = undefined; }, (e) => { error = e; redraw(); }); }); return error ? errorView(error, () => { error = undefined; redraw(); }) : progress(); }
  if (!ticking) ticking = setInterval(() => { if (location.hash.startsWith(at('local', 'plan'))) lookAtPlan(1900); else { clearInterval(ticking); ticking = undefined; } }, 2000);
  return html`<p class="p-lead">${tp('This is a limit of your own on this computer, made like a subscription. It is not a real plan: nothing is sold, and no account is involved.', '呢個係你自己喺呢部電腦定嘅上限，扮訂閱咁樣。唔係真計劃：冇嘢賣，亦都唔使戶口。')}</p>${meters(p)}${chooser(p)}<div class="p-two wide">${prices(p)}${credits(p)}</div>${counts()}${history(p)}`;
}

/** For the bottom line of every page: how much is left, or that it waits. */
export function planLine(): TemplateResult | typeof nothing {
  const p = aiPlan(); if (!p || (!p.plan && !p.credits.on)) return nothing;
  const most = p.limits ? Math.max(...(['five', 'week'] as const).flatMap((s) => PARTS.filter(([x]) => x === 'cpu' || p.card).map(([x]) => Math.min(1, p[s][x] / (p.limits![s][x] * 60))))) : undefined;
  return html`<a href=${at('local', 'plan')} id="plan-line" class=${p.held ? 'held' : ''}>${p.held ? tp('AI plan: resting', 'AI 計劃：抖緊') : most === undefined ? tp(`Play credits: ${money(p.credits.balance)}`, `玩具點數：${money(p.credits.balance)}`) : tp(`AI plan: ${Math.floor((1 - most) * 100)}% left`, `AI 計劃：仲有 ${Math.floor((1 - most) * 100)}%`)}</a>`;
}

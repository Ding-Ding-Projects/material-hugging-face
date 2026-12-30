// Repositories that are still being made. The next step, putting files in, is open from the first moment: what is
// sent meanwhile waits for the repository and goes out by itself. When making it stops, everything stays here,
// also after the app was closed, and one press goes on.
import { nothing, TemplateResult } from 'lit';
import { html, say } from '../words';
import { btn, iconBtn, icon, progress } from '../c';
import { zh } from '../cantonese';
import { tp } from '../i18n';
import { redraw, refresh } from '../load';
import { confirm, toast } from '../ui';
import { moment } from '../motion/moment';
import { provide } from '../workbar';
import { workChanged } from '../work-news';
import { ApiError, change, hub, RepoType } from './api';
import { readText } from './files';
import { repoHref } from './format';
import { me } from './state';
import { dropWaiting, hold, sendWaiting, uploadPanel, waitingUploads, whenUploads, Waiting } from './upload';

export interface Wish { type: RepoType; name: string; owner: string; visibility: string; sdk: string; hardware: string; about: string; license: string; card: boolean }
interface Making { repo: string; wish: Wish; account: string; state: 'making' | 'failed' | 'done'; step: 'repo' | 'card'; tried?: boolean; error?: string; open?: () => void }
const KEY = 'material-hugging-face.making.v1';
let list: Making[] = [], cardOf: (w: Wish) => string = () => '', began = false;
export const makings = (): readonly Making[] => list;

function keep(): void {
  const open = list.filter((m) => m.state !== 'done');
  try { if (open.length) localStorage.setItem(KEY, JSON.stringify(open.map((m) => ({ repo: m.repo, wish: m.wish, account: m.account, step: m.step, uploads: waitingUploads(m.wish.type, m.repo) })))); else localStorage.removeItem(KEY); } catch { /* full or closed off: it still works until the app ends */ }
}
whenUploads(keep);
provide('making', () => list.filter((m) => m.state !== 'done').map((m) => ({ id: `mk:${m.repo}`, icon: 'add_circle', title: m.repo, held: m.state === 'failed', detail: m.state === 'failed' ? tp('Not made yet', '仲未整好') : tp('Being made', '整緊'), href: '#/publish', resume: m.state === 'failed' ? () => void run(m) : undefined })));

async function run(m: Making): Promise<void> {
  if (m.state === 'making' && m.tried) return;
  const again = !!m.tried, w = m.wish; m.tried = true; m.state = 'making'; m.error = undefined; keep(); redraw(); workChanged();
  try {
    if (m.step === 'repo') {
      try { await change('Create a repository', 'repo.create', { name: w.name, organization: w.owner === me()?.name ? undefined : w.owner, type: w.type, visibility: w.visibility, ...(w.type === 'space' ? { sdk: w.sdk, hardware: w.hardware || undefined } : {}) }); }
      // Tried again after the answer was lost: then it is there already, and it is this person's own.
      catch (e) { if (!(again && e instanceof ApiError && e.status === 409)) throw e; }
      m.step = 'card'; keep();
    }
    if (w.card && w.type !== 'kernel') {
      let text = cardOf(w);
      // A Space is started by what its card says, so the lines Hugging Face wrote stay in it.
      if (w.type === 'space') { const old = await readText('space', m.repo, 'main', 'README.md').then((x) => x.text, () => ''), head = /^---\n([\s\S]*?)\n---/.exec(old)?.[1]; text = `---\n${head ?? `title: ${w.name}\nsdk: ${w.sdk}`}${w.license ? `\nlicense: ${w.license}` : ''}${w.about ? `\nshort_description: ${JSON.stringify(w.about.slice(0, 60))}` : ''}\n---\n${text.replace(/^---[\s\S]*?\n---\n/, '')}`; }
      const r = await hub()!.commit({ type: w.type, repo: m.repo, branch: 'main', title: 'Add a card', ops: [{ add: 'README.md', text }] }); if (!r.ok) throw new Error(r.error);
    }
    m.state = 'done'; keep(); refresh(`repo:${w.type}:${m.repo}`); m.open!(); moment('published', m.repo);
    toast(tp(`${m.repo} is there`, `${m.repo} 整好喇`), { action: tp('Open it', '打開'), onAction: () => { location.hash = repoHref(w.type, m.repo); } });
  } catch (e) { m.state = 'failed'; m.error = (e as Error).message; }
  keep(); redraw(); workChanged();
}

/** Starts making it, and leaves the page free at once. The same one is never started twice. */
export function make(wish: Wish): boolean {
  const repo = `${wish.owner}/${wish.name}`; if (list.some((m) => m.repo === repo && m.wish.type === wish.type && m.state !== 'done')) return false;
  const m: Making = { repo, wish, account: me()!.name, state: 'making', step: 'repo' }; m.open = hold(wish.type, repo);
  list = [m, ...list.filter((x) => !(x.repo === repo && x.wish.type === wish.type))]; void run(m); return true;
}
/** The words of a first card come from the page that asks for them. Also brings back what the app was closed on. */
export function startMaking(card: (w: Wish) => string): void {
  cardOf = card; if (began) return; began = true;
  let old: (Pick<Making, 'repo' | 'wish' | 'account' | 'step'> & { uploads: Waiting[] })[] = []; try { old = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { /* unreadable: nothing to bring back */ }
  for (const o of Array.isArray(old) ? old : []) { if (typeof o?.repo !== 'string' || !o.wish?.name) continue; list.push({ repo: o.repo, wish: o.wish, account: o.account, step: o.step === 'card' ? 'card' : 'repo', state: 'failed', tried: true, error: 'The app was closed before this was finished.', open: hold(o.wish.type, o.repo) }); for (const u of o.uploads ?? []) sendWaiting(o.wish.type, o.repo, u); }
  if (list.length) redraw();
}

async function giveUp(m: Making): Promise<void> {
  const n = waitingUploads(m.wish.type, m.repo).length;
  if (n && !(await confirm(tp('Give this up?', '放棄呢個？'), tp(`${n === 1 ? 'An upload waits' : `${n} uploads wait`} for it. What waits is taken off the list; your files stay where they are.`, `有 ${n} 個上載等緊佢。會喺清單攞走，你啲檔案留喺原位。`), tp('Give it up', '放棄')))) return;
  dropWaiting(m.wish.type, m.repo); list = list.filter((x) => x !== m); keep(); redraw(); workChanged();
}

export function makingCards(): TemplateResult | typeof nothing {
  if (!list.length) return nothing;
  return html`${list.map((m) => html`<section class="card h-making" data-key=${m.repo} aria-label=${m.repo}><div class="row sb"><h2>${icon(m.state === 'done' ? 'check_circle' : m.state === 'failed' ? 'error' : 'hourglass_top')}<span data-user-text>${m.repo}</span></h2>
      ${m.state === 'done' ? html`<span class="row">${btn(tp('Open it', '打開'), () => { location.hash = repoHref(m.wish.type, m.repo); }, { kind: 'tonal', icon: 'open_in_new' })}${iconBtn('close', tp('Put this away', '收起'), () => { list = list.filter((x) => x !== m); redraw(); })}</span>` : m.state === 'failed' ? html`<span class="row">${btn(tp('Give it up', '放棄'), () => void giveUp(m), { kind: 'text' })}${btn(tp('Try again', '再試'), () => void run(m), { icon: 'refresh', disabled: m.account !== me()?.name, why: tp(`It was started by ${m.account}. Sign in with that account first.`, `係 ${m.account} 開始嘅，先用返嗰個帳戶登入。`) })}</span>` : nothing}</div>
    <p role="status">${m.state === 'done' ? tp('It is on Hugging Face. Uploads go straight to it.', '已經喺 Hugging Face，上載會直接送去。') : m.state === 'failed' ? html`<span class="h-error">${zh(m.error)}</span> ${tp('What you put together below is kept, and goes out by itself once this is made.', '你喺下面準備好嘅嘢會留住，整好咗就會自己送出去。')}` : m.step === 'card' ? tp('Its card is being written. You can already add files.', '寫緊張卡。你而家已經可以加檔案。') : tp('Hugging Face is making it. You can already add files: they go out by themselves once it is there.', 'Hugging Face 整緊。你而家已經可以加檔案，整好就會自己送出去。')}</p>
    ${m.state === 'making' ? progress() : nothing}${uploadPanel(m.wish.type, m.repo)}</section>`)}`;
}

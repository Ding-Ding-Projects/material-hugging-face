// The pages that only the website has: the start of the workshop, downloads, status and the list of what is here.
import { nothing, TemplateResult } from 'lit';
import { html } from '@app/words';
import { tp } from '@app/i18n';
import { btn, chip, icon, plain, select } from '@app/c';
import { redraw } from '@app/load';
import { newSearch, searchBox, filterBy } from '@app/regex/search-box';
import { pageHeader, card, empty } from '@app/views/parts';
import { projectStatus } from '@app/views/project-status';
import { buildLine } from '@app/build';
import { openPalette } from '@app/palette';
import { startOnboarding } from '@app/onboarding';
import { startTour } from '@app/records/tour';
import { rendered } from '@app/records/rendered';
import { fetchReleases, fetchBuild, compareVersions, Published, Build } from '@app/records/releases';
import { buildPanel } from '@app/views/updates';
import { formatTime, copy } from '@app/ui';
import { exportData } from '@app/exports';
import { t } from '@app/i18n';
import { cantonese } from '@app/cantonese';
import { TOOLS } from './tools';
import { withSite, Version, FileOf, mb } from './site';
import { checksChart } from './chart';
import { picturesView } from './pictures';
import { designsView, card as designCard } from './designs';
import { resetView, resetSmall } from './reset';
import LIST from './features.json';

const TONES = ['a', 'b', 'c', 'd'];
const tile = (href: string, ic: string, name: string, about: string, tone: number) => html`<li><a class="tool-card" href=${href}><span class="tool-top"><span class="tool-icon ${TONES[tone % 4]}">${icon(ic)}</span></span><strong>${name}</strong><span class="muted">${about}</span></a></li>`;

/* Downloads */
type Kind = keyof Version['files'];
const KINDS: [Kind, string, () => string, () => string][] = [
  ['online', 'cloud_download', () => tp('Windows online installer', 'Windows 網上安裝'), () => tp('One small file that fetches the newest version', '一個細檔案，自己攞最新版本')],
  ['setup', 'install_desktop', () => tp('Windows offline installer', 'Windows 離線安裝'), () => tp('Works without the internet and keeps itself up to date', '冇網絡都裝到，之後自動更新')],
  ['portable', 'usb', () => tp('Windows portable', 'Windows 便攜版'), () => tp('One file, nothing to install', '一個檔，唔使安裝')],
  ['deb', 'terminal', () => tp('Linux package', 'Linux 套件'), () => 'Debian, Ubuntu'],
  ['appimage', 'apps', () => 'AppImage', () => tp('Any Linux, one file', '任何 Linux，一個檔')],
  ['tar', 'folder_zip', () => tp('Linux portable', 'Linux 便攜版'), () => 'tar.gz'],
  ['ext', 'extension', () => tp('Browser extension', '瀏覽器擴充'), () => tp('Sends a page to the app', '將網頁交畀個程式')],
];
const fileTile = (f: FileOf | undefined, [, ic, name, about]: (typeof KINDS)[number], i: number) => (f ? html`<li><a class="tool-card wd-file" href=${f.url}><span class="tool-top"><span class="tool-icon ${TONES[i % 4]}">${icon(ic)}</span><span class="t-badge done">${mb(f.size)}</span></span><strong>${name()}</strong><span class="muted">${about()}</span></a></li>` : nothing);
let notes: Published[] | undefined, coming: Build | undefined, asked = false, trouble = '', version = '';
function askNews(now: string): void {
  if (asked) return; asked = true;
  void fetchReleases().then((l) => { notes = l; }, () => { trouble = tp('What is new could not be read from GitHub.', '由 GitHub 讀唔到有乜新嘢。'); }).then(redraw);
  void fetchBuild(now).then((b) => { coming = b; redraw(); }, () => {});
}
const downloadsView = (): TemplateResult => withSite((s) => {
  const newest = s.releases[0], r = s.releases.find((x) => x.v === version) ?? newest; askNews(newest.v);
  const said = notes?.find((n) => n.version === r.v), later = notes?.find((n) => compareVersions(n.version, newest.v) > 0);
  return html`${pageHeader(tp('Downloads', '下載'), tp('Free, for Windows and Linux. Every file comes from GitHub.', '免費，Windows 同 Linux 都有。所有檔案都喺 GitHub 嚟。'))}
    <div class="wd-filter">${select(tp('Version', '版本'), r.v, s.releases.map((x) => [x.v, `${x.v}, ${formatTime(Date.parse(x.date))}`]), (v) => { version = v; redraw(); }, 'version')}</div>
    ${later ? html`<p role="status" class="wd-note">${icon('new_releases')}<span>${tp(`Version ${later.version} came out after this page was made.`, `呢頁整好之後出咗版本 ${later.version}。`)} <a href=${later.url} target="_blank" rel="noreferrer">${tp('Get it on GitHub', '去 GitHub 攞')}</a></span></p>` : nothing}
    <ul class="tool-grid">${KINDS.map((k, i) => fileTile(r.files[k[0]], k, i))}</ul>
    <p class="help">${t('updates.unsigned')} ${r.files.sumsWin ? html`<a href=${r.files.sumsWin.url}>${tp('Check sums for Windows', 'Windows 核對碼')}</a>` : nothing} ${r.files.sumsLinux ? html`<a href=${r.files.sumsLinux.url}>${tp('for Linux', 'Linux 核對碼')}</a>` : nothing}</p>
    ${coming && coming.state !== 'none' && coming.state !== 'published' ? card(buildPanel(coming)) : nothing}
    ${said ? card(html`<h2>${icon('new_releases')}${tp(`New in ${r.v}`, `${r.v} 有乜新`)}</h2><div data-user-text>${rendered(said.notes, { label: t('rendered.release'), base: said.url })}</div>`) : trouble ? html`<p role="status">${trouble}</p>` : nothing}`;
});

/* What changed: the notes of every version, read from GitHub */
const seek = newSearch();
const changesView = (): TemplateResult => withSite((s) => { askNews(s.releases[0].v);
  const { items } = filterBy(seek, notes ?? [], (n) => `${n.version} ${n.date} ${n.notes}`, redraw);
  return html`${pageHeader(t('nav.changelog'), tp('What is new in each version, newest first.', '每個版本有乜新，最新行先。'), notes?.length ? btn(tp('Export', '匯出'), () => exportData('changelog', items.map((n) => ({ version: n.version, date: n.date, notes: n.notes }))), { kind: 'text', icon: 'download' }) : undefined)}
    <div class="wd-filter">${searchBox({ label: tp('Search the changes', '搜尋改動'), state: seek, onChange: redraw, id: 'changes-search' })}</div>
    ${trouble ? card(html`<p role="status">${trouble}</p>${btn(tp('Try again', '再試'), () => { trouble = ''; asked = false; redraw(); }, { kind: 'tonal', icon: 'refresh' })}`) : !notes ? html`<p class="muted" role="status">${tp('Asking GitHub', '問緊 GitHub')}</p>` : items.length ? items.map((n, i) => html`<details class="card wd-change" data-m="change:${n.version}" ?open=${!i || !!seek.text}><summary><strong>${n.version}</strong> <span class="muted">${n.date}</span></summary><div data-user-text>${rendered(n.notes, { label: t('rendered.release'), base: n.url })}</div></details>`) : empty(tp('No version says that.', '冇版本提過呢樣。'), 'update')}`;
});

/* Status */
const statusView = (): TemplateResult => withSite((s) => html`${pageHeader(tp('Status', '狀態'), tp('How the project and this site are doing right now.', '個項目同呢個網站而家點。'))}
  ${checksChart()}
  <div class="grid">${projectStatus()}${card(html`<h2>${icon('language')}${tp('This site', '呢個網站')}</h2>${buildLine()}<dl class="h-facts"><div><dt>${tp('Newest version known here', '呢度知道嘅最新版本')}</dt><dd>${s.releases[0].v}</dd></div><div><dt>${tp('Versions to choose from', '可以揀嘅版本')}</dt><dd>${s.releases.length}</dd></div><div><dt>${tp('Designs', '設計')}</dt><dd>${s.designs.length}</dd></div><div><dt>${tp('Made', '整好')}</dt><dd>${formatTime(Date.parse(s.built), { seconds: true })}</dd></div></dl>
    ${btn(tp('Copy details', '複製資料'), () => void copy(`Made ${s.built}, newest version ${s.releases[0].v}, ${s.designs.length} designs, ${navigator.userAgent}`, tp('Details', '資料')), { kind: 'text', icon: 'content_copy' })}`)}</div>`);

/* What is here */
interface Feature { en: string; yue: string; state: 'done' | 'partly' | 'not'; at?: string; note?: [string, string] }
const FEATURES = LIST as unknown as Feature[], find = newSearch();
let only = '';
const STATE = { done: () => tp('Works here', '用得'), partly: () => tp('Partly', '部分'), not: () => tp('Needs more than a web page', '網頁做唔到') };
const said = (f: Feature) => (cantonese() ? f.yue : f.en);
function featuresView(): TemplateResult {
  const count = (k: string) => FEATURES.filter((f) => f.state === k).length, { items } = filterBy(find, FEATURES.filter((f) => !only || f.state === only), (f) => `${f.en} ${f.yue} ${f.note?.join(' ') ?? ''}`, redraw);
  return html`${pageHeader(tp('What is here', '呢度有乜'), tp('Every feature of this site, with the place to try it.', '呢個網站每樣功能，同埋去邊度試。'), btn(tp('Export', '匯出'), () => exportData('features', FEATURES.map((f) => ({ feature: f.en, state: f.state, note: f.note?.[0] ?? '' }))), { kind: 'text', icon: 'download' }))}
    <div class="wd-filter">${searchBox({ label: tp('Find a feature', '搵功能'), state: find, onChange: redraw, id: 'features-search' })}</div>
    <div class="chip-row" role="group" aria-label=${tp('Show', '顯示')}>${chip(tp(`Everything, ${FEATURES.length}`, `全部 ${FEATURES.length}`), !only, () => { only = ''; redraw(); })}${(['done', 'partly', 'not'] as const).filter(count).map((k) => chip(`${STATE[k]()}, ${count(k)}`, only === k, () => { only = k; redraw(); }))}</div>
    ${items.length ? html`<ul class="wd-features">${items.map((f) => html`<li class=${f.state} data-m="feature:${f.en}">${icon({ done: 'check_circle', partly: 'timelapse', not: 'desktop_windows' }[f.state])}<span class="f1"><strong>${said(f)}</strong>${f.note ? html`<small>${tp(...f.note)}</small>` : nothing}</span><span class="muted">${STATE[f.state]()}</span>${f.at ? html`<a href=${f.at} aria-label="${tp('Open', '打開')}: ${said(f)}">${tp('Open', '打開')}</a>` : nothing}</li>`)}</ul>` : empty(tp('Nothing matches that.', '冇嘢啱呢個字。'), 'checklist')}`;
}

/* The first page */
const homeView = (): TemplateResult => withSite((s) => { const r = s.releases[0], f = r.files;
  return html`<div class="wd-home">
    <section class="wd-hero"><div><h1>${tp('A workshop in your browser', '瀏覽器入面嘅工作室')}</h1><p>${tp('Convert files, write, draw, build a site or keep sign-in codes. No account, and your files stay on this device.', '轉檔、寫字、畫畫、砌網站、存登入碼。唔使戶口，檔案淨係留喺呢部機。')}</p>
        <div class="row wrap">${btn(tp('Find anything', '搵嘢'), openPalette, { icon: 'search', important: true })}${btn(tp('Make it yours', '合你心水'), () => startOnboarding(), { kind: 'tonal', icon: 'tune' })}${btn(tp('Show me around', '帶我行一轉'), () => startTour(0), { kind: 'text', icon: 'tour' })}</div></div>
      ${plain() ? nothing : html`<div class="wd-shapes" aria-hidden="true"><i class="s1">${icon('sync_alt')}</i><i class="s2">${icon('draw')}</i><i class="s3">${icon('web')}</i><i class="s4">${icon('key')}</i></div>`}</section>
    <h2>${tp('Tools', '工具')}</h2><ul class="tool-grid">${TOOLS.map((x, i) => tile(`#/tools/${x.id}`, x.icon, t(x.titleKey), tp(...x.about), i))}${tile('#/draw', 'draw', t('nav.draw'), tp('Pens, shapes and notes on any picture', '喺任何圖上面畫同寫嘢'), 1)}${tile('#/authenticator', 'key', t('nav.authenticator'), tp('Sign-in codes for any account', '任何帳戶嘅登入碼'), 2)}</ul>
    ${resetSmall()}
    <section class="wd-app"><div><h2>${tp('The app these tools come from', '呢啲工具嘅老家')}</h2><p>${tp(`Material Hugging Face ${r.v}: models, datasets, Spaces and chat in one window.`, `Material Hugging Face ${r.v}：模型、數據集、Space 同傾偈，一個視窗齊晒。`)}</p>
        <div class="row wrap">${f.setup ? html`<a class="wd-btn" href=${f.setup.url}>${plain() ? nothing : icon('download')}${tp(`Setup, ${mb(f.setup.size)}`, `安裝版，${mb(f.setup.size)}`)}</a>` : nothing}${f.portable ? html`<a class="wd-btn tonal" href=${f.portable.url}>${tp(`Portable, ${mb(f.portable.size)}`, `便攜版，${mb(f.portable.size)}`)}</a>` : nothing}<a href="#/downloads">${tp('Everything else', '其他')}</a></div></div>${buildLine()}</section>
    <h2>${tp('Designs to take along', '攞得走嘅設計')}</h2><div class="wd-strip">${['app/Main', 'app/Chat', 'page/Phone', 'page/Page'].map((id) => s.designs.find((d) => d.id === id)).concat(s.designs.slice(4, 8)).filter((d, i, l) => d && l.indexOf(d) === i).slice(0, 6).map((d) => designCard(d!))}</div><p><a href="#/designs">${tp(`All ${s.designs.length} designs`, `全部 ${s.designs.length} 個設計`)}</a></p>
    <h2>${tp('Also here', '仲有')}</h2><ul class="tool-grid">${tile('#/help', 'menu_book', t('nav.help'), tp('Articles about every part of the app', '程式每部分嘅文章'), 0)}${tile('../material-hugging-face-guide.pdf', 'picture_as_pdf', tp('The guide as a PDF', '教學 PDF'), tp('Every article, with pages the size of a phone', '全部文章，手機咁大一頁'), 1)}${tile('#/pictures', 'photo_library', tp('Pictures', '相'), tp('The app as it runs', '程式行緊嘅樣'), 2)}${tile('#/questions', 'quiz', t('nav.questions'), tp('Short answers', '簡短答案'), 1)}${tile('#/appearance', 'palette', t('nav.appearance'), tp('Change how anything here looks', '改呢度任何嘢嘅樣'), 2)}${tile('#/status', 'monitoring', tp('Status', '狀態'), tp('The checks of the project, live', '個項目嘅檢查，即時'), 3)}${tile('#/features', 'checklist', tp('What is here', '呢度有乜'), tp('Every feature and where to try it', '每樣功能同去邊度試'), 0)}${tile('../', 'arrow_back', tp('Start page', '首頁'), tp('Pictures and the short story', '有圖嘅簡介'), 1)}</ul>
  </div>`; });

const VIEWS: Record<string, () => TemplateResult> = { home: homeView, downloads: downloadsView, designs: designsView, pictures: picturesView, changelog: changesView, status: statusView, features: featuresView, reset: resetView };
export const hubPage = (name: string, _params: string[]): TemplateResult | undefined => VIEWS[name]?.();

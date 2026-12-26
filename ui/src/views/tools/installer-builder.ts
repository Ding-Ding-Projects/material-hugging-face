// The installer builder: choose the folder with a program in it, look at what goes in, then build
// it in one or more kinds: a small setup exe, Inno Setup, NSIS, MSI or a portable zip.
import { TemplateResult, nothing } from 'lit';
import { html } from '../../words';
import { tp } from '../../i18n';
import { btn, icon, iconBtn, select, textField, toggle } from '../../c';
import { toast } from '../../ui';
import { code } from '../../hub/form';
import { load, redraw, refresh } from '../../load';
import { pathField } from '../../pathfield';
import { note, panel } from './parts';

interface Plan { folder: string; count: number; bytes: number; programs: string[]; left: { name: string }[]; leftCount: number }
type Act = <T>(what: string, request: object, done: (value: T) => string) => Promise<void>;

type Kind = 'exe' | 'inno' | 'nsis' | 'msi' | 'zip';
const KINDS: [Kind, string, [string, string]][] = [
  ['exe', 'Setup.exe', ['Small and quick, made with what Windows has', '細同快，用 Windows 自己有嘅嘢整']],
  ['inno', 'Inno Setup', ['An exe with pages, packed small', '有版面嘅 exe，壓得好細']],
  ['nsis', 'NSIS', ['An exe with pages, starts fast', '有版面嘅 exe，開得快']],
  ['msi', 'MSI', ['What companies roll out to many computers', '公司派去好多部電腦嗰種']],
  ['zip', 'Portable zip', ['Nothing to install, unpack and run', '唔使裝，解開就用']]];
// The project stays on this computer, so it is there the next time.
const KEY = 'material-hugging-face.installer.v1', blank = { folder: '', name: '', version: '1.0.0', publisher: '', main: '', licence: '', kinds: ['exe'] as Kind[], everyone: false, desktop: false, open: true };
const form: typeof blank = (() => { try { return { ...blank, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...blank }; } })();
const change = (o: Partial<typeof blank>) => { Object.assign(form, o); try { localStorage.setItem(KEY, JSON.stringify(form)); } catch { /* kept for this visit */ } redraw(); };
const set = (key: 'folder' | 'name' | 'version' | 'publisher' | 'main' | 'licence') => (v: string) => change({ [key]: v });
let script: { name: string; text: string } | undefined;
let shown = '';

function setUp(p: Plan, act: Act, ask: <T>(request: object) => Promise<T>): TemplateResult {
  if (!p.programs.length) return note('bad', tp('This folder has no program (.exe) to install.', '呢個資料夾冇程式（.exe）可以裝。'));
  const main = p.programs.includes(form.main) ? form.main : p.programs[0];
  const request = (kind: Kind) => ({ folder: p.folder, name: form.name.trim(), version: form.version.trim(), publisher: form.publisher.trim(), main, kind, licence: form.licence.trim() || undefined, everyone: form.everyone, desktop: form.desktop, open: form.open });
  const named = (k: Kind) => KINDS.find(([id]) => id === k)![1];
  // Each kind is a job of its own, so one that fails holds back none of the others.
  const build = () => { for (const k of KINDS.map(([id]) => id).filter((id) => form.kinds.includes(id))) void act<{ target: string }>(tp(`Making ${named(k)} for ${form.name.trim()}`, `整緊 ${form.name.trim()} 嘅 ${named(k)}`), { op: 'setup-build', ...request(k) }, (r) => tp(`Ready: ${r.target}. It was not run.`, `整好喇：${r.target}。冇行過佢。`)); };
  const read = (k: Kind) => void ask<{ name: string; text: string }>({ op: 'setup-script', ...request(k) }).then((r) => { script = r; redraw(); }, (e: Error) => toast(e.message, { tone: 'error' }));
  const pages = form.kinds.some((k) => ['inno', 'nsis', 'msi'].includes(k)), able = !!form.name.trim() && !!form.version.trim() && form.kinds.length > 0;
  return panel(tp('The installer', '安裝程式'), html`<div class="t-pad t-stack">
    <p>${tp(`${p.count} files, ${+(p.bytes / 1024 ** 2).toFixed(1)} MB go in.`, `會放入 ${p.count} 個檔案，${+(p.bytes / 1024 ** 2).toFixed(1)} MB。`)}</p>
    ${p.leftCount ? note('warn', tp(`Left out as secret or unreadable (${p.leftCount}): ${p.left.slice(0, 8).map((f) => f.name).join(', ')}`, `${p.leftCount} 個冇放入去，因為似係秘密或者讀唔到：${p.left.slice(0, 8).map((f) => f.name).join('、')}`)) : nothing}
    <div class="h-half"><div class="t-stack">${textField(tp('Program name', '程式名'), form.name, set('name'))}
    ${textField(tp('Version', '版本'), form.version, set('version'))}
    ${textField(tp('Publisher (optional)', '出版者（可以唔填）'), form.publisher, set('publisher'))}
    ${select(tp('The Start menu opens', '開始功能表開邊個'), main, p.programs.map((n): [string, string] => [n, n]), set('main'), 'setup-main')}
    ${pages ? html`${toggle(tp('For everyone on the computer', '俾部電腦所有人用'), form.everyone, (v) => change({ everyone: v }), tp('Asks for administrator rights. Off installs for one account.', '會要管理員權限。熄咗就淨係裝俾一個帳戶。'))}
      ${toggle(tp('Shortcut on the desktop', '桌面捷徑'), form.desktop, (v) => change({ desktop: v }))}
      ${form.kinds.some((k) => k === 'inno' || k === 'nsis') ? toggle(tp('Offer to open it at the end', '裝完問開唔開'), form.open, (v) => change({ open: v })) : nothing}` : nothing}</div>
    <div class="t-stack"><h3>${tp('Kinds', '種類')}</h3>
    <ul class="h-pick">${KINDS.map(([k, name, about]) => html`<li><button role="checkbox" aria-checked=${String(form.kinds.includes(k))} class=${form.kinds.includes(k) ? 'on' : ''} @click=${() => change({ kinds: form.kinds.includes(k) ? form.kinds.filter((x) => x !== k) : [...form.kinds, k] })}><span class="f1"><strong>${k === 'zip' ? tp('Portable zip', '免安裝 zip') : name}</strong><small>${tp(...about)}</small></span>${form.kinds.includes(k) ? icon('check') : nothing}</button></li>`)}</ul>
    </div></div>
    ${pages ? html`
      ${pathField({ id: 'setup-licence', label: tp('Licence to show, a text file (optional)', '要顯示嘅授權文字檔（可以唔填）'), value: form.licence, kind: 'file', onChange: set('licence'), update: redraw })}
      <p class="muted">${tp('These three are made by their own free compilers. Each is fetched from nuget.org the first time and checked before use. The choices above are for them; Setup.exe installs for one account with a Start menu entry.', '呢三種用佢哋自己嘅免費編譯器整，第一次會由 nuget.org 攞，核對過先用。上面嘅選擇係俾佢哋用；Setup.exe 淨係裝俾一個帳戶，有開始功能表。')}</p>
      <div class="row wrap">${form.kinds.filter((k) => ['inno', 'nsis', 'msi'].includes(k)).map((k) => btn(tp(`See the ${named(k)} script`, `睇 ${named(k)} 腳本`), () => read(k), { kind: 'text', icon: 'code', disabled: !able }))}</div>
      ${script ? html`<div class="row sb"><strong>${script.name}</strong>${iconBtn('close', tp('Close the script', '閂咗腳本'), () => { script = undefined; redraw(); })}</div>${code(script.text)}` : nothing}` : nothing}
    <p class="muted">${tp('None of them is signed, so Windows may warn whoever runs one. They are saved beside the folder and replace nothing.', '全部都冇簽名，行嘅人可能會見到 Windows 警告。檔案放喺資料夾隔籬，唔會蓋過任何嘢。')}</p>
    <div class="row">${btn(form.kinds.length > 1 ? tp(`Build ${form.kinds.length} kinds`, `整 ${form.kinds.length} 種`) : tp('Build the installer', '整安裝程式'), build, { kind: 'filled', icon: 'deployed_code', disabled: !able, why: !form.kinds.length ? tp('Choose a kind.', '揀一種。') : tp('Give it a name and a version.', '改返個名同版本。') })}</div></div>`);
}

export function installerBuilder(ask: <T>(request: object) => Promise<T>, act: Act): TemplateResult {
  const look = () => {
    shown = form.folder.trim();
    if (!form.name) change({ name: shown.split(/[\\/]/).filter(Boolean).pop() ?? '' });
    refresh('machines:setup');
  };
  return html`<div class="t-col">
    ${panel(tp('Installer builder', '安裝程式製作'), html`<div class="t-pad t-stack">
      ${pathField({ id: 'setup-folder', label: tp('Folder with the program', '放程式嘅資料夾'), value: form.folder, kind: 'folder', onChange: set('folder'), update: redraw })}
      <div class="row">${btn(tp('See what goes in', '睇下有乜'), look, { kind: shown === form.folder.trim() && shown ? 'outlined' : 'filled', icon: 'search', disabled: !form.folder.trim() })}</div></div>`)}
    ${shown ? load<Plan>(`machines:setup:${shown}`, () => ask({ op: 'setup-preview', folder: shown }), (p) => setUp(p, act, ask)) : nothing}
  </div>`;
}

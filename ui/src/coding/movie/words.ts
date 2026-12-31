// The words below the film, one plain sentence for each scene.
import { tp } from '../../i18n';
import type { MSession } from './scenes';
import type { Kind, Scene } from './scenes';

const base = (p: string) => p.split('/').pop() || p;
const names = (l: string[]) => (l.length > 2 ? tp(`${base(l[0])} and ${l.length - 1} more`, `${base(l[0])} 同另外 ${l.length - 1} 個`) : l.map(base).join(tp(' and ', ' 同 ')));
export const ICONS: Record<Kind, string> = { task: 'person', say: 'chat', think: 'psychology', look: 'menu_book', write: 'edit', run: 'terminal', web: 'public', helper: 'smart_toy', tool: 'extension', note: 'info', end: 'flag' };
export const KINDS: Record<Kind, () => string> = { task: () => tp('You ask', '你問'), say: () => tp('It says', '佢話'), think: () => tp('It thinks', '佢諗緊'), look: () => tp('It reads', '佢睇嘢'), write: () => tp('It writes', '佢寫嘢'), run: () => tp('A command', '一句指令'), web: () => tp('On the internet', '上網'), helper: () => tp('A helper', '一個幫手'), tool: () => tp('A tool', '一件工具'), note: () => tp('A note', '提一提'), end: () => tp('The end', '完') };

/** What happens in this scene. While it is open, how it ends is not told yet. safe takes keys and passwords out of words that come from the session. */
export function caption(s: Scene, who: string, safe: (key: string, text?: string) => string, open = false): string {
  const said = safe(`${s.key}q`, s.text).split('\n')[0].slice(0, 90), no = s.refused;
  switch (s.kind) {
    case 'task': return tp(`You ask ${who}`, `你叫 ${who} 做嘢`);
    case 'say': return tp(`${who} says`, `${who} 話`);
    case 'think': return tp(`${who} thinks it over`, `${who} 諗緊`);
    case 'look': return s.places.length ? tp(`${who} looks at ${names(s.places)}`, `${who} 睇緊 ${names(s.places)}`) : said ? tp(`${who} searches for ${said}`, `${who} 搵緊 ${said}`) : tp(`${who} looks around in the folder`, `${who} 睇緊資料夾有咩`);
    case 'write': { const f = base(safe(`${s.key}n`, s.file?.path)), more = s.more ? tp(`, and ${s.more} more files`, `，仲有 ${s.more} 個檔案`) : ''; if (no) return tp(`You said no to a change in ${f}`, `你唔俾佢改 ${f}`); if (s.bad) return tp(`The change in ${f} did not work`, `改 ${f} 唔成功`);
      return (s.file?.how === 'add' ? tp(`${who} writes a new file, ${f}`, `${who} 寫緊新檔案 ${f}`) : s.file?.how === 'delete' ? tp(`${who} deletes ${f}`, `${who} 刪緊 ${f}`) : tp(`${who} changes ${f}`, `${who} 改緊 ${f}`)) + more; }
    case 'run': if (no) return tp('You said no to this command', '你唔俾佢行呢句'); if (s.running || open) return tp(`${who} runs a command`, `${who} 行緊一句指令`); if (s.tests) return s.tests.fail ? tp(`${s.tests.fail} of ${s.tests.pass + s.tests.fail} tests did not pass`, `${s.tests.pass + s.tests.fail} 個測試有 ${s.tests.fail} 個唔過`) : tp(`All ${s.tests.pass} tests passed`, `${s.tests.pass} 個測試全部過`);
      return s.bad ? tp(`The command failed${s.code ? ` with ${s.code}` : ''}`, `指令失敗${s.code ? `，結束碼 ${s.code}` : ''}`) : tp('The command went well', '指令行得好好');
    case 'web': return said ? tp(`${who} looks on the internet: ${said}`, `${who} 上網睇：${said}`) : tp(`${who} looks on the internet`, `${who} 上網睇嘢`);
    case 'helper': return said ? tp(`A helper goes off: ${said}`, `派咗個幫手：${said}`) : tp('A helper goes off', '派咗個幫手');
    case 'tool': return tp(`${who} uses ${s.name ?? 'a tool'}`, `${who} 用緊 ${s.name ?? '一件工具'}`);
    case 'note': return s.bad ? tp(`A problem: ${said}`, `有問題：${said}`) : s.name === 'shorter' ? tp('The history was made shorter', '紀錄縮短咗') : s.name === 'stopped' ? tp('You stopped it here', '你喺度停咗佢') : said || tp('A note', '提一提');
    case 'end': return s.bad ? tp('It stopped with a problem', '出咗問題停咗') : tp('The end', '完');
  }
}
/** What to say while nothing new came for a while. Only what is known. */
export function waiting(s: MSession, who: string, seconds: number): string {
  const time = seconds >= 3 ? tp(`, ${Math.floor(seconds)} s`, `，${Math.floor(seconds)} 秒`) : '';
  if (s.outside) return tp(`${who} is at work${time}. A step shows once it is over`, `${who} 做緊嘢${time}。每一步做完先會出現`);
  return s.state === 'starting' ? tp(`${who} is getting ready${time}`, `${who} 準備緊${time}`) : tp(`${who} thinks${time}`, `${who} 諗緊${time}`);
}

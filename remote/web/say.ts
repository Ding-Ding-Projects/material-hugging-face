// Why something did not work, in words people use. The server and the computers send short codes.
import { tp } from '@app/i18n';
import { toast } from '@app/ui';
import type { Answer } from './net';
const waits = (s = 0) => (s < 90 ? tp(`${s} seconds`, `${s} 秒`) : tp(`${Math.ceil(s / 60)} minutes`, `${Math.ceil(s / 60)} 分鐘`));
export function why(r: Answer): string {
  switch (r.code) {
    case 'username': return tp('Use letters and numbers, up to 40 of them. Dots, spaces and dashes may stand in between.', '用字母同數字，最多 40 個，中間可以有點、空格同橫線。');
    case 'short': return tp('Use at least 10 characters.', '最少要 10 個字。');
    case 'long': return tp('That is longer than 200 characters.', '長過 200 個字喇。');
    case 'easy': return tp('That one is too easy to guess. A few words that do not belong together work well.', '太易估喇。幾個唔關事嘅字夾埋就啱。');
    case 'closed': return tp('This page has an owner already. Sign in instead.', '呢版已經有主人，請登入。');
    case 'here': return tp('Registering works only on the computer that hosts this page.', '淨係喺裝住呢版嗰部電腦度先登記到。');
    case 'wrong': return r.wait ? tp(`That username and password do not go together. Wait ${waits(r.wait)} before the next try.`, `用戶名同密碼唔夾。等 ${waits(r.wait)} 先再試。`) : tp('That username and password do not go together.', '用戶名同密碼唔夾。');
    case 'wait': return tp(`Too many wrong tries. Wait ${waits(r.wait)}.`, `錯得太多次。等 ${waits(r.wait)}。`);
    case 'nobody': return tp('Nobody has registered yet. Load the page again.', '仲未有人登記。重新載入呢版。');
    case 'busy': return tp('A lot is going on right now. Try again in a moment.', '而家好忙，等陣再試。');
    case 'away': return tp('That computer is away: its app is closed, or it sleeps.', '嗰部電腦唔喺度：程式閂咗，或者佢瞓咗。');
    case 'slow': return tp('That computer did not answer in time.', '嗰部電腦冇及時答。');
    case 'look': return tp('That computer allows looking only. Its owner can change this in the app there.', '嗰部電腦淨係畀人睇。可以喺嗰邊個程式改。');
    case 'off': return tp('Control from this page is switched off on that computer.', '嗰部電腦閂咗由呢版控制。');
    case 'app': return tp('This step is done in the desktop app itself.', '呢一步要喺桌面程式度做。');
    case 'yolo': return tp('This job never asks, so it takes nothing from this page. Stopping it always works.', '呢份工唔會問人，所以唔收呢版嘅嘢。停就隨時都得。');
    case 'gone': return tp('That is not there any more.', '嗰樣嘢冇咗喇。');
    case 'gone-away': return tp('The page cannot be reached right now.', '而家連唔到呢版。');
    case 'large': return tp('That is too large to send.', '太大，送唔到。');
    case 'name': return tp('Another computer has that name.', '另一部電腦用咗呢個名。');
    case 'needs': return r.error ?? tp('Something is missing on that computer.', '嗰部電腦仲欠啲嘢。');
    default: return r.error || tp('That did not work. Try again.', '唔得。再試多次。');
  }
}
/** Tells what went wrong and hands the answer on. */
export function told<T extends Answer>(r: T): T { if (!r.ok) toast(why(r), { tone: 'error', timeout: 8000 }); return r; }

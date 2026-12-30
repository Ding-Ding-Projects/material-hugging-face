// The words for how much an agent may do alone.
import { tp } from '../i18n';
import type { Rights, Tool } from './state';

export const LEVELS: { id: Rights; icon: string; name: () => string; about: (tool: Tool) => string }[] = [
  { id: 'read', icon: 'visibility', name: () => tp('Only looks', '淨係睇'), about: () => tp('It reads and answers. It changes nothing.', '佢讀嘢同答你，乜都唔改。') },
  { id: 'ask', icon: 'shield', name: () => tp('Asks first', '問咗先'), about: () => tp('It asks before each change and each command.', '每次改嘢或者行指令之前都問你。') },
  { id: 'edit', icon: 'edit_document', name: () => tp('Edits alone', '自己改檔案'), about: () => tp('Files in the folder change without asking. Commands still ask.', '資料夾入面嘅檔案唔問就改，指令照問。') },
  { id: 'folder', icon: 'folder_managed', name: () => tp('Works alone in the folder', '喺資料夾入面自己做'), about: (t) => (t === 'codex' ? tp('Files and commands inside the folder go on alone, held in by its sandbox. More than that asks.', '資料夾入面嘅檔案同指令自己做，有沙盒圍住。超出就問。') : tp('Files and commands go on alone. OpenCode has no sandbox, so a command could still reach other places.', '檔案同指令自己做。OpenCode 冇沙盒，指令仲係可能掂到其他地方。')) },
  { id: 'yolo', icon: 'local_fire_department', name: () => tp('Full yolo', '全放手'), about: () => tp('It never asks, on this whole computer.', '成部電腦都唔會問你。') },
];
export const level = (r: Rights) => LEVELS.find((l) => l.id === r)!;
export const EFFORTS: [string, () => string][] = [['', () => tp('As the model likes', '跟個模型')], ['minimal', () => tp('Hardly thinks', '幾乎唔諗')], ['low', () => tp('Thinks a little', '諗少少')], ['medium', () => tp('Thinks', '諗吓')], ['high', () => tp('Thinks long', '諗耐啲')], ['xhigh', () => tp('Thinks very long', '諗好耐')]];

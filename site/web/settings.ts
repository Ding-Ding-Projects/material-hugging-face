// The app has its Hugging Face account and folders here. A web page has the way back to the start page.
import type { SettingItem } from '@app/views/settings-items';
import { btn } from '@app/c';
import { tp } from '@app/i18n';
export const HUB_ITEMS: SettingItem[] = [
  { id: 'start', section: 'connection', label: 'web.set.start', help: 'web.set.start.help', from: () => tp('Nothing is stored for this', '呢樣冇嘢儲存'), control: () => btn(tp('Open the start page', '打開首頁'), () => { location.href = '../'; }, { kind: 'text' }) },
];

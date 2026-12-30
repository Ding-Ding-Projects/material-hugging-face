import type { SettingItem } from '@app/views/settings-items';
import { btn } from '@app/c';
import { tp } from '@app/i18n';
export const HUB_ITEMS: SettingItem[] = [{ id: 'devices', section: 'connection', label: 'web.set.devices', help: 'web.set.devices.help', from: () => tp('Kept by the server of this page', '由呢版嘅伺服器保存'), control: () => btn(tp('Open', '打開'), () => { location.hash = '#/settings'; }, { kind: 'text' }) }];

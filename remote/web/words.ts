// Words of the hosted page, and the words of the app that would be wrong here.
import { HUB_COPY as APP } from '@app/hub/i18n';
export const HUB_COPY: Record<string, [string, string]> = {
  ...APP,
  'loading': ['Loading', '載入中'],
  'web.now': ['Now', '而家'], 'web.agents': ['Agents', '幫手'], 'web.models': ['Models', '模型'], 'web.computers': ['Your computers', '你嘅電腦'],
  'palette.placeholder': ['Search or run a command', '搜尋或者行指令'],
  'settings.section.connection': ['This page', '呢版'],
  'web.set.devices': ['Devices and password', '裝置同密碼'], 'web.set.devices.help': ['Who is signed in, with a way to throw each out.', '邊個登入咗，仲可以逐個趕走。'],
  'confusion.title': ['Help with confusing parts', '搞唔清楚就嚟呢度'],
};

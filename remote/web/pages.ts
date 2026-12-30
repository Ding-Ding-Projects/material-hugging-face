// The pages of the hosted page. The rail, the bottom bar and the search all read this list.
export interface Page { id: string; key: string; icon: string; emojiOnly?: string; group: PageGroup }
export type PageGroup = 'work' | 'hub' | 'mine' | 'app';
export const PAGE_GROUPS: PageGroup[] = ['work', 'mine', 'app'];
export const PAGES: Page[] = [
  { id: 'now', key: 'web.now', icon: 'speed', group: 'work' },
  { id: 'chat', key: 'nav.chat', icon: 'forum', group: 'work' },
  { id: 'agents', key: 'web.agents', icon: 'smart_toy', group: 'work' },
  { id: 'models', key: 'web.models', icon: 'deployed_code', group: 'work' },
  { id: 'home', key: 'web.computers', icon: 'devices', group: 'work' },
  { id: 'settings', key: 'nav.settings', icon: 'settings', group: 'app' },
  { id: 'notifications', key: 'nav.notifications', icon: 'notifications', group: 'app' },
  { id: 'appearance', key: 'nav.appearance', icon: 'palette', group: 'mine' },
  { id: 'locks', key: 'nav.locks', icon: 'lock', group: 'mine' },
  { id: 'history', key: 'nav.history', icon: 'history', group: 'app' },
  { id: 'confusion', key: 'confusion.title', icon: 'help', emojiOnly: '🐤', group: 'app' },
];
export const RAIL = ['now', 'chat', 'agents', 'models', 'settings'];
export const railFor = (_height: number): string[] => RAIL;
export const RAIL_FOOT: string[] = [];
export const BOTTOM_BAR = RAIL;

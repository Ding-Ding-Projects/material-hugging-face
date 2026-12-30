// Every destination the app has. The rail, the bottom bar, the tabs, the catalog and the command
// palette all read this list, so a new page appears in all of them at once.
export interface Page { id: string; key: string; icon: string; emojiOnly?: string; group: PageGroup }

/** The headings the catalog files the pages under. */
export type PageGroup = 'work' | 'hub' | 'mine' | 'app';
export const PAGE_GROUPS: PageGroup[] = ['work', 'hub', 'mine', 'app'];

export const PAGES: Page[] = [
  { id: 'home', key: 'nav.home', icon: 'home', group: 'work' },
  { id: 'chat', key: 'nav.chat', icon: 'forum', group: 'work' },
  { id: 'code', key: 'nav.code', icon: 'code_blocks', group: 'work' },
  { id: 'hub', key: 'nav.hub', icon: 'deployed_code', group: 'hub' },
  { id: 'inference', key: 'nav.inference', icon: 'bolt', group: 'hub' },
  { id: 'agents', key: 'nav.agents', icon: 'smart_toy', group: 'hub' },
  { id: 'train', key: 'nav.train', icon: 'model_training', group: 'hub' },
  { id: 'evaluate', key: 'nav.evaluate', icon: 'leaderboard', group: 'hub' },
  { id: 'compute', key: 'nav.compute', icon: 'memory', group: 'hub' },
  { id: 'local', key: 'nav.local', icon: 'computer', group: 'hub' },
  { id: 'publish', key: 'nav.publish', icon: 'upload', group: 'hub' },
  { id: 'actions', key: 'nav.actions', icon: 'list_alt', group: 'hub' },
  { id: 'commands', key: 'nav.commands', icon: 'terminal', group: 'hub' },
  { id: 'config', key: 'nav.config', icon: 'tune', group: 'hub' },
  { id: 'account', key: 'nav.account', icon: 'account_circle', group: 'hub' },
  { id: 'activity', key: 'nav.activity', icon: 'swap_horiz', group: 'work' },
  { id: 'notifications', key: 'nav.notifications', icon: 'notifications', group: 'work' },
  { id: 'tools', key: 'nav.tools', icon: 'handyman', group: 'work' },
  { id: 'resets', key: 'nav.resets', icon: 'timelapse', group: 'work' },
  { id: 'draw', key: 'nav.draw', icon: 'draw', group: 'work' },
  { id: 'extensions', key: 'nav.extensions', icon: 'extension', group: 'work' },
  { id: 'appearance', key: 'nav.appearance', icon: 'palette', group: 'mine' },
  { id: 'locks', key: 'nav.locks', icon: 'lock', group: 'mine' },
  { id: 'tickets', key: 'nav.tickets', icon: 'support_agent', group: 'mine' },
  { id: 'authenticator', key: 'nav.authenticator', icon: 'key', group: 'mine' },
  { id: 'confusion', key: 'confusion.title', icon: 'help', emojiOnly: '🐤', group: 'app' },
  { id: 'history', key: 'nav.history', icon: 'history', group: 'app' },
  { id: 'changelog', key: 'nav.changelog', icon: 'update', group: 'app' },
  { id: 'updates', key: 'nav.updates', icon: 'system_update_alt', group: 'app' },
  { id: 'questions', key: 'nav.questions', icon: 'quiz', group: 'app' },
  { id: 'problems', key: 'nav.problems', icon: 'bug_report', group: 'app' },
  { id: 'data', key: 'nav.data', icon: 'folder_managed', group: 'app' },
  { id: 'help', key: 'nav.help', icon: 'menu_book', group: 'app' },
  { id: 'settings', key: 'nav.settings', icon: 'settings', group: 'app' },
];

/** The rail: the everyday pages, then More, with the account and Settings at the foot. A low window shows
 * fewer, in the order of RAIL_FIRST. Every other page is in More, in Search and in the tabs. */
export const RAIL = ['home', 'chat', 'code', 'hub', 'inference', 'compute', 'local', 'train', 'evaluate', 'agents', 'tools'];
const RAIL_FIRST = ['home', 'chat', 'hub', 'code', 'local', 'tools', 'inference', 'compute', 'train', 'agents', 'evaluate'];
export const railFor = (height: number): string[] => { const room = Math.max(4, Math.floor((height - 56 - 3 * 64 - 60) / 62)); const keep = RAIL_FIRST.slice(0, room); return RAIL.filter((id) => keep.includes(id)); };
export const RAIL_FOOT = ['account', 'settings'];

/** The destinations kept in the bottom bar on a narrow window; the rest are behind More. */
export const BOTTOM_BAR = ['home', 'chat', 'hub', 'local'];

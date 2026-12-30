// The pages of the workshop. The rail, the bottom bar, the tabs, the list of pages and the search all read this.
export interface Page { id: string; key: string; icon: string; emojiOnly?: string; group: PageGroup }
export type PageGroup = 'work' | 'hub' | 'mine' | 'app';
export const PAGE_GROUPS: PageGroup[] = ['work', 'hub', 'mine', 'app'];
export const PAGES: Page[] = [
  { id: 'home', key: 'nav.home', icon: 'home', group: 'work' },
  { id: 'tools', key: 'nav.tools', icon: 'handyman', group: 'work' },
  { id: 'draw', key: 'nav.draw', icon: 'draw', group: 'work' },
  { id: 'reset', key: 'web.reset', icon: 'avg_pace', group: 'work' },
  { id: 'downloads', key: 'web.downloads', icon: 'download', group: 'hub' },
  { id: 'designs', key: 'web.designs', icon: 'dashboard_customize', group: 'hub' },
  { id: 'status', key: 'web.status', icon: 'monitoring', group: 'hub' },
  { id: 'pictures', key: 'web.pictures', icon: 'photo_library', group: 'hub' },
  { id: 'changelog', key: 'nav.changelog', icon: 'update', group: 'hub' },
  { id: 'features', key: 'web.features', icon: 'checklist', group: 'hub' },
  { id: 'activity', key: 'nav.activity', icon: 'swap_horiz', group: 'work' },
  { id: 'notifications', key: 'nav.notifications', icon: 'notifications', group: 'work' },
  { id: 'appearance', key: 'nav.appearance', icon: 'palette', group: 'mine' },
  { id: 'locks', key: 'nav.locks', icon: 'lock', group: 'mine' },
  { id: 'tickets', key: 'nav.tickets', icon: 'support_agent', group: 'mine' },
  { id: 'authenticator', key: 'nav.authenticator', icon: 'key', group: 'mine' },
  { id: 'confusion', key: 'confusion.title', icon: 'help', emojiOnly: '🐤', group: 'app' },
  { id: 'help', key: 'nav.help', icon: 'menu_book', group: 'app' },
  { id: 'questions', key: 'nav.questions', icon: 'quiz', group: 'app' },
  { id: 'history', key: 'nav.history', icon: 'history', group: 'app' },
  { id: 'problems', key: 'nav.problems', icon: 'bug_report', group: 'app' },
  { id: 'settings', key: 'nav.settings', icon: 'settings', group: 'app' },
];
/** The rail shows as many as fit, in the order of FIRST; the rest are in More. */
export const RAIL = ['home', 'tools', 'draw', 'downloads', 'designs', 'help', 'status', 'reset', 'appearance'];
const FIRST = ['home', 'tools', 'downloads', 'reset', 'designs', 'help', 'draw', 'appearance', 'status'];
export const railFor = (height: number): string[] => { const keep = FIRST.slice(0, Math.max(4, Math.floor((height - 56 - 3 * 64 - 60) / 62))); return RAIL.filter((id) => keep.includes(id)); };
export const RAIL_FOOT = ['confusion', 'settings'];
export const BOTTOM_BAR = ['home', 'tools', 'downloads', 'confusion'];

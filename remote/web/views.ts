import type { TemplateResult } from 'lit';
import { computersView } from './computers';
import { nowView } from './now';
import { chatView } from './chat';
import { agentsView } from './agents';
import { modelsView } from './models';
import { accountView } from './account';
import { settingsView } from '@app/views/settings';
import { redraw } from '@app/load';
const VIEWS: Record<string, (params: string[]) => TemplateResult> = { home: computersView, now: nowView, chat: chatView, agents: agentsView, models: modelsView, settings: (p) => (p.length ? settingsView(p[0] === 'all' ? [] : p, redraw) : accountView()) };
/** What each page wants to hear about from the computer on screen. */
export const TOPICS: Record<string, string[]> = { now: ['now'], chat: ['chats', 'chat'], agents: ['agents', 'agent'], models: ['models', 'now'], settings: ['settings'] };
export const hubPage = (name: string, params: string[]): TemplateResult | undefined => VIEWS[name]?.(params);

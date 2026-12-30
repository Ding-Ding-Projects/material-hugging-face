// The app's tools stay in the app.
import type { TemplateResult } from 'lit';
export interface Tool { id: string; icon: string; titleKey: string; about: [string, string]; words: string; host?: boolean; load: () => Promise<{ view: (params: string[]) => TemplateResult }> }
export const TOOLS: Tool[] = [];

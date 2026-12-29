// The tools that work in a browser. The others need the app, and their cards open the article about them.
import type { TemplateResult } from 'lit';
import { LOCAL_TOOLS } from '@app/views/tools/feat-tools';
import { FEAT_API } from '@app/views/tools/feat-api';
export interface Tool { id: string; icon: string; titleKey: string; about: [string, string]; words: string; host?: boolean; load: () => Promise<{ view: (params: string[]) => TemplateResult }> }
export const TOOLS: Tool[] = [...LOCAL_TOOLS, ...FEAT_API.filter((x) => x.id === 'api')].map((x) => (x.id === 'web' ? { ...x, about: ['Drag a site together and take it with you as files', '拖拖拉拉砌個網站，成個攞走'] } : { ...x, host: false }));

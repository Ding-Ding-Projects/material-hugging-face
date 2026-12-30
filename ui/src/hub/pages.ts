// Which page of the Hugging Face side belongs to an address.
import { TemplateResult } from 'lit';
import { homeView } from './home';
import { browseView } from './browse';
import { repoView } from './repo';
import { collectionView, paperView, userView } from './paper';
import { chatView } from './chat/view';
import { playgroundView } from './playground';
import { computeView } from './compute';
import { localView } from './local';
import { publishView } from './publish';
import { actionsView } from './actions';
import { configView } from './config';
import { accountView } from './account';
import { agentsView } from './chat/agents';
import { trainView } from './train';
import { evaluateView } from './evaluate';
import { orgView } from './org';
import { commandsView } from './commands';
import { codingView } from '../coding/view';

const VIEWS: Record<string, (params: string[]) => TemplateResult> = {
  code: codingView, agents: agentsView, org: orgView, commands: commandsView, train: trainView, evaluate: evaluateView, home: homeView, hub: browseView, repo: repoView, paper: paperView, collection: collectionView, user: userView, chat: chatView, inference: playgroundView, compute: computeView, local: localView, publish: publishView, actions: actionsView, config: configView, account: accountView,
};
export const hubPage = (name: string, params: string[]): TemplateResult | undefined => VIEWS[name]?.(params);

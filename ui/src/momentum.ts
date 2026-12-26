// The Momentum focus aid: after an action that has an obvious follow up, offer it.
import { settings } from './settings';
import { t } from './i18n';
import { toast } from './ui';

export interface NextStep { key: string; href: string }
export interface Finished { op: string; type?: unknown; repo?: unknown; num?: unknown }

const repo = (x: Finished, tab = '') => (typeof x.repo === 'string' && x.repo.includes('/') ? `#/repo/${String(x.type ?? 'model')}/${encodeURIComponent(x.repo)}${tab}` : '#/hub');

export function nextStep(done: Finished): NextStep | null {
  switch (done.op) {
    case 'download': return { key: 'next.download', href: done.type === 'model' ? '#/local/servers' : '#/local/cache' };
    case 'repo.create': return { key: 'next.repo', href: '#/publish' };
    case 'upload': return { key: 'next.upload', href: repo(done) };
    case 'discussion.create': return { key: 'next.discussion', href: repo(done, '/community') };
    case 'discussion.comment': return { key: 'next.comment', href: repo(done, '/community') };
    case 'job.run': return { key: 'next.job', href: '#/compute/jobs' };
    case 'endpoint.create': return { key: 'next.endpoint', href: '#/compute/endpoints' };
    default: return null;
  }
}

export function offerNext(done: Finished): void {
  if (!settings.effective().adhd.momentum) return;
  const next = nextStep(done);
  if (next) toast(t(next.key), { action: t('action.open'), onAction: () => { location.hash = next.href; }, timeout: 10000 });
}

import { expect, it } from 'vitest';
import { render } from 'lit';
import { confusionView } from '../src/views/confusion';
import { state } from '../src/hub/state';
import { provide } from '../src/workbar';
import '../src/hub/arrivals';
import { tabTitle } from '../src/tabs';

it('is called just by its picture, and tells of every kind of work with its steps', () => {
  expect(tabTitle('confusion')).toBe('🐤');
  const d = { type: 'model', revision: 'main', total: 100, speed: 5, added: 0, path: '', count: 1, finished: 0, now: [], done: 25 }, box = document.createElement('div');
  state.downloads = [{ ...d, id: '1', repo: 'a/runs', state: 'running' }, { ...d, id: '2', repo: 'a/waits', state: 'waiting' }, { ...d, id: '3', repo: 'a/held', state: 'paused' }] as any; provide('test', () => [{ id: 'x', icon: 'memory', title: 'A model', detail: 'Starting the model' }]);
  render(confusionView(), box); const [now, next] = [...box.querySelectorAll('.card')].filter((x) => /Running now|Waiting/.test(x.textContent!));
  expect(now.textContent).toContain('Running now (2)'); expect(now.textContent).toContain('a/runs'); expect(now.textContent).toContain('Starting the model'); expect(next.textContent).toContain('Waiting (2)'); expect(next.textContent).toContain('a/waits');
  expect(next.querySelector('[aria-label="Go on: a/held"], [label="Go on: a/held"]')).not.toBeNull(); state.downloads = []; provide('test', () => []); render(confusionView(), box); expect(box.textContent).toContain('All calm');
});

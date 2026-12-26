import { afterAll, beforeAll, expect, it } from 'vitest';
import { backend, until } from './hub-backend';
import { startState, state } from '../src/hub/state';
import { copySheet } from '../src/hub/copy-repo';

let b: Awaited<ReturnType<typeof backend>>;
beforeAll(async () => { b = await backend(); startState(); await until(() => state.ready && state.accounts.length, 'the account'); });
afterAll(() => b.close());
const press = (l: string) => [...document.querySelectorAll<HTMLElement>('.sheet md-filled-button')].find((x) => x.textContent!.trim().endsWith(l))!.click();
it('says that Hugging Face made the copy', async () => { copySheet('model', 'tiny/chat-7b'); press('Copy it'); await until(() => /Hugging Face copied it to tester\/chat-7b/.test(document.body.textContent!), 'the words'); expect(document.querySelector('.sheet')).toBeNull(); });
it('offers the way through this computer when Hugging Face refuses, and says so afterwards', async () => {
  b.fake.state.noCopy = true; copySheet('model', 'tiny/chat-7b'); press('Copy it'); await until(() => /cannot be duplicated/.test(document.body.textContent!), 'the reason');
  expect(document.body.textContent).toContain('You can still fetch the files here'); press('Copy it'); await until(() => /files went by way of this computer to tester\/chat-7b/.test(document.body.textContent!), 'the copy'); expect(b.fake.state.commits.length).toBeGreaterThan(0);
});

import { linkFor } from './link.js';

const $ = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const found = linkFor(tab?.url ?? '');
$('name').textContent = found ? found.name : 'No repository here';
$('about').textContent = found ? (found.file ? 'This file' : 'The whole repository. The app shows its size and asks first.') : 'Open a model, a dataset or a Space on huggingface.co.';
$('go').disabled = !found;
$('go').addEventListener('click', async () => { await chrome.tabs.update(tab.id, { url: found.link }); window.close(); });
const { capture } = await chrome.storage.local.get('capture');
$('capture').checked = !!capture;
$('capture').addEventListener('change', (e) => chrome.storage.local.set({ capture: e.target.checked }));

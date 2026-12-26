// A menu on pages and links of huggingface.co, and, when the person turns it on, every file the
// browser would download from there. The app asks before anything starts.
import { linkFor } from './link.js';

const open = (link, tabId) => (tabId === undefined ? chrome.tabs.create({ url: link }) : chrome.tabs.update(tabId, { url: link }));

chrome.runtime.onInstalled.addListener(() => {
  const at = { documentUrlPatterns: ['https://huggingface.co/*'] };
  chrome.contextMenus.create({ id: 'link', title: 'Download this link with Material Hugging Face', contexts: ['link'], targetUrlPatterns: ['https://huggingface.co/*'] });
  chrome.contextMenus.create({ id: 'page', title: 'Download with Material Hugging Face', contexts: ['page'], ...at });
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  const found = linkFor(info.menuItemId === 'link' ? info.linkUrl : info.pageUrl);
  if (found) void open(found.link, tab?.id);
});

chrome.downloads.onCreated.addListener(async (item) => {
  const { capture } = await chrome.storage.local.get('capture');
  // The address before the redirect says which file it is. One that began long ago is left alone.
  const found = capture && item.state === 'in_progress' ? linkFor(item.url) : null;
  if (!found?.file) return;
  await chrome.downloads.cancel(item.id).catch(() => {});
  await chrome.downloads.erase({ id: item.id }).catch(() => {});
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  await open(found.link, tab?.id);
});

/**
 * Background service worker.
 *
 * Two small, genuine responsibilities:
 *  1. Make sure chrome.storage.local has a bookmarks array from first run,
 *     so downstream reads never have to guess about undefined state.
 *  2. Inject content.js on demand if a YouTube tab was already open before
 *     the extension was installed/reloaded (Chrome only auto-injects
 *     content scripts into tabs loaded *after* that point). This is the
 *     reason the "scripting" permission is requested at all.
 */

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get('bookmarks');
  if (!Array.isArray(existing.bookmarks)) {
    await chrome.storage.local.set({ bookmarks: [] });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'ENSURE_CONTENT_SCRIPT') {
    chrome.scripting
      .executeScript({ target: { tabId: message.tabId }, files: ['content/content.js'] })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true; // keep the message channel open for the async response
  }
});

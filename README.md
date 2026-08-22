# YouTube Timeline Bookmarks

A Chrome extension for bookmarking exact moments in YouTube videos. Pause a
video, name the moment, save it — then jump straight back to it later.

No account, no backend, no external services. Everything lives in your
browser via `chrome.storage.local`.

---

## Installation

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the `youtube-video-bookmarks` folder (this folder).
5. Pin the extension from the puzzle-piece icon in the toolbar if you'd like it visible at all times.

No build step, no dependencies to install — it's plain HTML/CSS/JS.

## Usage

1. Open a YouTube video.
2. Play it, then pause at the moment you want to remember.
3. Click the extension icon.
4. Type a name for the bookmark.
5. Click **Save Bookmark**.
6. Switch to the **Library** tab any time to see, search, edit, or delete everything you've saved.
7. Click **Open** on a bookmark to jump back to that exact timestamp — in the current tab if that video is already open there, or in a new tab otherwise.

---

## Architecture

```
              Chrome Extension
                     │
        ┌────────────┴────────────┐
        │                         │
      Popup                  Background
   (popup/popup.*)         Service Worker
        │                (background/background.js)
        │                         │
        ▼                         │ (on-demand injection
  Content Script  ◄───────────────┘  fallback only)
 (content/content.js)
        │
        ▼
   YouTube Page
   (the <video> element + location)
```

- **Popup** (`popup/`) is the UI: it decides which screen to show, reads/writes bookmarks, and asks the content script for the live video state.
- **Content script** (`content/content.js`) runs only on `https://www.youtube.com/*`. It reads the page's `<video>` element and URL directly — no page-context bridging is needed because `currentTime`, `duration`, etc. are standard DOM properties, not something gated behind YouTube's own JavaScript.
- **Background service worker** (`background/background.js`) does two small jobs: initializes storage on first install, and injects the content script on demand if a YouTube tab was already open *before* the extension was installed or reloaded (Chrome only auto-injects content scripts into tabs that load *after* that point).
- **Utils** (`utils/`) are shared, dependency-free helper modules for time formatting, YouTube URL parsing, and storage — loaded as plain scripts into the popup (no bundler, per the "keep it simple" design goal).

## How timestamp detection works

When you click the extension icon, the popup:

1. Checks the **active tab's URL** locally (no messaging yet) to decide whether it's a specific YouTube video (`/watch?v=...`), a Short, some other YouTube page (home, search, channel), or something else entirely.
2. If it's a video page, it messages the content script for the live state.
3. The content script reads `document.querySelector('video')` directly and returns `video.currentTime` (raw seconds) and `video.duration`, plus the video ID from the URL and the title from `document.title` (with the trailing " - YouTube" stripped).
4. Because the content script reads these values fresh, at request time, straight from the live DOM — rather than caching them at page load — it stays correct across YouTube's single-page-app navigations (video A → video B) with no extra navigation-tracking code required.

Seconds are stored raw (e.g. `512`) alongside a formatted display string (`"08:32"`, or `"1:12:35"` past the one-hour mark).

## Popup ↔ content script communication

Two message types, sent via `chrome.tabs.sendMessage` / `chrome.runtime.onMessage`:

- `GET_VIDEO_STATE` → content script responds with `{ ok, videoId, videoTitle, currentTime, duration }`, or `{ ok: false, reason }` if it's a Short, not a watch page, or the player can't be found.
- `SEEK_TO` → used only when you click **Open** on a bookmark for a video that's already playing in the active tab; it sets `video.currentTime` directly instead of opening a redundant new tab.

If the content script hasn't been injected yet (e.g. the extension was just installed while a YouTube tab was already sitting open), the popup asks the background worker to inject it on demand, then retries once.

## How bookmarks are stored

Everything is kept in `chrome.storage.local` under a single `bookmarks` array, so it survives closing the popup, closing Chrome, and restarting the computer:

```js
{
  bookmarks: [
    {
      id: "generated-uuid",
      videoId: "ABC123",
      videoUrl: "https://www.youtube.com/watch?v=ABC123&t=512s",
      videoTitle: "React Tutorial for Beginners",
      bookmarkName: "React state explanation",
      timestamp: 512,
      formattedTimestamp: "08:32",
      duration: 2310,
      createdAt: "2026-08-23T10:30:00.000Z"
    }
  ]
}
```

Saving a bookmark at a timestamp within one second of an existing one for the same video shows a "duplicate" confirmation rather than silently overwriting anything — you choose to save another one or cancel.

## Non-YouTube page detection

The popup classifies the active tab's URL *before* doing anything else:

| URL | Result |
|---|---|
| `youtube.com/watch?v=...` | Normal bookmark UI |
| `youtube.com/shorts/...` | "Shorts aren't supported" message |
| `youtube.com/` (home), `/results?...` (search), `/@channel` | "YouTube Required" alert |
| Any other domain, or a `chrome://` page | "YouTube Required" alert |

For anything other than a valid watch page, the popup never attempts to message a content script or inject anything — so `chrome://` pages and other restricted pages never throw an error, they simply show the same friendly alert.

## Permissions, and why each is needed

| Permission | Why |
|---|---|
| `storage` | Persist bookmarks locally via `chrome.storage.local`. |
| `activeTab` | Read the active tab's URL/title when you click the extension icon, without needing broad access to every open tab. |
| `scripting` | Lets the background worker inject the content script into a YouTube tab that was already open before install/reload — the one case Chrome won't auto-inject for you. |
| `host_permissions: https://www.youtube.com/*` | Lets the content script run on YouTube and lets the background worker's on-demand injection target it persistently (not just for the current click). |

Nothing broader than this is requested — no `<all_urls>`, no `tabs`, no `history`.

## Known limitations

- **YouTube Shorts are not supported.** Shorts play through a scrolling feed of multiple video elements, and reliably identifying *which one* is currently active well enough to trust a saved timestamp isn't something this version does — rather than guess, it shows a clear "not supported" message.
- Only `https://www.youtube.com/...` is handled. `youtu.be` short links and `m.youtube.com` aren't matched by the content script in this version (in practice, `youtu.be` links typically redirect to `www.youtube.com` before you'd pause and bookmark anyway).
- Live streams will show a bookmark UI, but the "position in video" progress bar shown in the Library can't meaningfully represent progress against an unbounded/live duration.
- The captured timestamp is a single snapshot taken when you open the popup (matching "pause the video, then open the extension"). If the video keeps playing in the background tab after that, use the **Refresh** link next to the timestamp to re-capture it before saving.

## Testing

The 13 scenarios below were used to validate the extension; each should hold true after loading it unpacked:

1. **Create a bookmark** — pause a video, save a name, confirm it appears.
2. **Multiple bookmarks on one video** — create several at different timestamps; all persist independently.
3. **Persistence** — create bookmarks, fully quit and reopen Chrome, confirm they're still in the Library.
4. **Open a bookmark** — confirm it lands on the right video at the right timestamp.
5. **SPA navigation** — go from one video to another without a page refresh (e.g. click a suggested video), then open the popup; it should detect the new video, not the old one.
6. **Non-YouTube site** (e.g. `google.com`) — shows the "YouTube Required" alert.
7. **YouTube homepage** — shows the alert (no specific video).
8. **YouTube search results** — shows the alert.
9. **Chrome internal pages** (`chrome://extensions`) — no JavaScript error, shows the alert.
10. **Search** — typing in the Library search box filters by bookmark name and video title as you type.
11. **Edit** — renaming a bookmark persists the new name and leaves its timestamp untouched.
12. **Delete** — requires confirmation, then removes the bookmark from storage and the list.
13. **Duplicate timestamp** — saving at (approximately) the same timestamp twice on the same video shows a warning instead of silently overwriting.

No build or test commands are required — load the folder unpacked and walk through the scenarios above directly in Chrome.

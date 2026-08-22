(function () {
  const { Time, YouTube, Storage } = window.YTB;

  // ---------------------------------------------------------------------
  // DOM references
  // ---------------------------------------------------------------------
  const el = {
    themeToggle: document.getElementById('themeToggle'),
    themeIconSun: document.getElementById('themeIconSun'),
    themeIconMoon: document.getElementById('themeIconMoon'),

    tabBtnBookmark: document.getElementById('tabBtnBookmark'),
    tabBtnLibrary: document.getElementById('tabBtnLibrary'),
    libraryCount: document.getElementById('libraryCount'),
    panelBookmark: document.getElementById('panelBookmark'),
    panelLibrary: document.getElementById('panelLibrary'),

    stateLoading: document.getElementById('stateLoading'),
    stateNotYoutube: document.getElementById('stateNotYoutube'),
    stateShorts: document.getElementById('stateShorts'),
    stateError: document.getElementById('stateError'),
    stateErrorText: document.getElementById('stateErrorText'),
    stateReady: document.getElementById('stateReady'),
    openYoutubeBtn: document.getElementById('openYoutubeBtn'),
    retryBtn: document.getElementById('retryBtn'),

    videoTitleText: document.getElementById('videoTitleText'),
    refreshTimeBtn: document.getElementById('refreshTimeBtn'),
    timestampValue: document.getElementById('timestampValue'),
    timestampFill: document.getElementById('timestampFill'),
    timestampPlayhead: document.getElementById('timestampPlayhead'),
    bookmarkNameInput: document.getElementById('bookmarkNameInput'),
    nameError: document.getElementById('nameError'),
    saveBookmarkBtn: document.getElementById('saveBookmarkBtn'),
    saveError: document.getElementById('saveError'),
    savedToast: document.getElementById('savedToast'),

    searchInput: document.getElementById('searchInput'),
    bookmarkList: document.getElementById('bookmarkList'),
    libraryEmpty: document.getElementById('libraryEmpty'),
    libraryNoResults: document.getElementById('libraryNoResults'),

    modalOverlay: document.getElementById('modalOverlay'),
    modalTitle: document.getElementById('modalTitle'),
    modalMessage: document.getElementById('modalMessage'),
    modalCancelBtn: document.getElementById('modalCancelBtn'),
    modalConfirmBtn: document.getElementById('modalConfirmBtn'),
  };

  const BOOKMARK_STATES = [
    el.stateLoading,
    el.stateNotYoutube,
    el.stateShorts,
    el.stateError,
    el.stateReady,
  ];

  /** Currently detected video info for the Bookmark tab, or null. */
  let currentVideo = null; // { tabId, videoId, videoUrl, videoTitle, timestamp, formattedTimestamp, duration }
  /** In-memory copy of all bookmarks, refreshed whenever the Library tab loads. */
  let allBookmarks = [];
  let editingBookmarkId = null;

  // ---------------------------------------------------------------------
  // Theme
  // ---------------------------------------------------------------------
  async function initTheme() {
    const { themePreference } = await chrome.storage.local.get('themePreference');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = themePreference || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    el.themeIconSun.hidden = theme !== 'dark';
    el.themeIconMoon.hidden = theme === 'dark';
  }

  el.themeToggle.addEventListener('click', async () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    await chrome.storage.local.set({ themePreference: next });
  });

  // ---------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------
  function switchTab(tab) {
    const isBookmark = tab === 'bookmark';
    el.tabBtnBookmark.classList.toggle('is-active', isBookmark);
    el.tabBtnLibrary.classList.toggle('is-active', !isBookmark);
    el.tabBtnBookmark.setAttribute('aria-selected', String(isBookmark));
    el.tabBtnLibrary.setAttribute('aria-selected', String(!isBookmark));
    el.panelBookmark.hidden = !isBookmark;
    el.panelLibrary.hidden = isBookmark;
    if (!isBookmark) renderLibrary();
  }

  el.tabBtnBookmark.addEventListener('click', () => switchTab('bookmark'));
  el.tabBtnLibrary.addEventListener('click', () => switchTab('library'));

  // ---------------------------------------------------------------------
  // Bookmark panel: state helpers
  // ---------------------------------------------------------------------
  function showBookmarkState(target) {
    BOOKMARK_STATES.forEach((node) => {
      node.hidden = node !== target;
    });
  }

  function updateTimestampUI(seconds, duration) {
    el.timestampValue.textContent = Time.formatSeconds(seconds);
    const pct = duration > 0 ? Math.min(100, (seconds / duration) * 100) : 0;
    el.timestampFill.style.width = `${pct}%`;
    el.timestampPlayhead.style.left = `${pct}%`;
  }

  // ---------------------------------------------------------------------
  // Talking to the active tab
  // ---------------------------------------------------------------------
  async function getActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab || null;
  }

  /** Sends GET_VIDEO_STATE, injecting content.js on demand if needed. */
  async function requestVideoState(tabId) {
    try {
      return await chrome.tabs.sendMessage(tabId, { type: 'GET_VIDEO_STATE' });
    } catch {
      // Content script likely wasn't injected yet (e.g. extension just
      // installed/reloaded while this tab was already open). Ask the
      // background worker to inject it, then try exactly once more.
      const ensured = await chrome.runtime.sendMessage({ type: 'ENSURE_CONTENT_SCRIPT', tabId });
      if (!ensured?.ok) return null;
      try {
        return await chrome.tabs.sendMessage(tabId, { type: 'GET_VIDEO_STATE' });
      } catch {
        return null;
      }
    }
  }

  async function initBookmarkPanel() {
    showBookmarkState(el.stateLoading);
    currentVideo = null;

    const tab = await getActiveTab();
    const urlType = YouTube.classifyUrl(tab?.url);

    if (urlType === 'unsupported' || urlType === 'youtube-other') {
      showBookmarkState(el.stateNotYoutube);
      return;
    }

    if (urlType === 'shorts') {
      showBookmarkState(el.stateShorts);
      return;
    }

    // urlType === 'watch'
    const response = await requestVideoState(tab.id);

    if (!response || !response.ok) {
      if (response?.reason === 'shorts-unsupported') {
        showBookmarkState(el.stateShorts);
        return;
      }
      el.stateErrorText.textContent =
        response?.reason === 'no-video'
          ? 'Unable to detect the current timestamp. Please refresh the page and try again.'
          : 'Unable to detect the YouTube video. Please refresh the page and try again.';
      showBookmarkState(el.stateError);
      return;
    }

    currentVideo = {
      tabId: tab.id,
      videoId: response.videoId,
      videoUrl: YouTube.buildWatchUrl(response.videoId, 0),
      videoTitle: response.videoTitle || 'Untitled video',
      timestamp: response.currentTime,
      duration: response.duration,
    };

    el.videoTitleText.textContent = currentVideo.videoTitle;
    el.videoTitleText.title = currentVideo.videoTitle;
    updateTimestampUI(currentVideo.timestamp, currentVideo.duration);
    el.bookmarkNameInput.value = '';
    el.nameError.hidden = true;
    el.saveError.hidden = true;
    showBookmarkState(el.stateReady);
  }

  el.openYoutubeBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://www.youtube.com/' });
  });

  el.retryBtn.addEventListener('click', initBookmarkPanel);

  el.refreshTimeBtn.addEventListener('click', async () => {
    if (!currentVideo) return;
    const response = await requestVideoState(currentVideo.tabId);
    if (response?.ok) {
      currentVideo.timestamp = response.currentTime;
      currentVideo.duration = response.duration;
      updateTimestampUI(currentVideo.timestamp, currentVideo.duration);
    }
  });

  // ---------------------------------------------------------------------
  // Save bookmark
  // ---------------------------------------------------------------------
  async function saveCurrentBookmark() {
    const name = el.bookmarkNameInput.value.trim();
    if (!name) {
      el.nameError.hidden = false;
      el.bookmarkNameInput.focus();
      return;
    }
    el.nameError.hidden = true;
    el.saveError.hidden = true;

    const roundedTimestamp = Time.roundSeconds(currentVideo.timestamp);

    const duplicate = await Storage.findDuplicate(currentVideo.videoId, roundedTimestamp);
    if (duplicate) {
      const proceed = await confirmModal(
        'Duplicate timestamp',
        `A bookmark already exists at this timestamp (${Time.formatSeconds(duplicate.timestamp)}). Save another one anyway?`,
        'Save Anyway'
      );
      if (!proceed) return;
    }

    try {
      await Storage.saveBookmark({
        videoId: currentVideo.videoId,
        videoUrl: YouTube.buildWatchUrl(currentVideo.videoId, roundedTimestamp),
        videoTitle: currentVideo.videoTitle,
        bookmarkName: name,
        timestamp: roundedTimestamp,
        formattedTimestamp: Time.formatSeconds(roundedTimestamp),
        duration: currentVideo.duration,
      });
      el.bookmarkNameInput.value = '';
      showToast();
      updateLibraryCount();
    } catch {
      el.saveError.hidden = false;
    }
  }

  function showToast() {
    el.savedToast.hidden = false;
    // Restart the CSS animation on repeat saves.
    el.savedToast.style.animation = 'none';
    void el.savedToast.offsetWidth;
    el.savedToast.style.animation = '';
    setTimeout(() => {
      el.savedToast.hidden = true;
    }, 2200);
  }

  el.saveBookmarkBtn.addEventListener('click', saveCurrentBookmark);
  el.bookmarkNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveCurrentBookmark();
  });

  // ---------------------------------------------------------------------
  // Library panel
  // ---------------------------------------------------------------------
  async function updateLibraryCount() {
    allBookmarks = await Storage.getAllBookmarks();
    el.libraryCount.hidden = allBookmarks.length === 0;
    el.libraryCount.textContent = String(allBookmarks.length);
  }

  async function renderLibrary() {
    allBookmarks = await Storage.getAllBookmarks();
    el.libraryCount.hidden = allBookmarks.length === 0;
    el.libraryCount.textContent = String(allBookmarks.length);
    renderFilteredList();
  }

  function renderFilteredList() {
    const query = el.searchInput.value.trim().toLowerCase();
    const filtered = query
      ? allBookmarks.filter(
          (b) =>
            b.bookmarkName.toLowerCase().includes(query) ||
            b.videoTitle.toLowerCase().includes(query)
        )
      : allBookmarks;

    el.bookmarkList.innerHTML = '';

    if (allBookmarks.length === 0) {
      el.libraryEmpty.hidden = false;
      el.libraryNoResults.hidden = true;
      return;
    }
    el.libraryEmpty.hidden = true;

    if (filtered.length === 0) {
      el.libraryNoResults.hidden = false;
      return;
    }
    el.libraryNoResults.hidden = true;

    filtered.forEach((bookmark) => el.bookmarkList.appendChild(buildCard(bookmark)));
  }

  function buildCard(bookmark) {
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'listitem');

    const pct =
      bookmark.duration > 0 ? Math.min(100, (bookmark.timestamp / bookmark.duration) * 100) : 0;

    card.innerHTML = `
      <div class="card__top">
        <p class="card__name" data-role="name">${escapeHtml(bookmark.bookmarkName)}</p>
        <div class="card__actions">
          <button class="card__action-btn" data-action="edit" title="Edit name" aria-label="Edit name">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button class="card__action-btn card__action-btn--danger" data-action="delete" title="Delete" aria-label="Delete">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          </button>
        </div>
      </div>
      <p class="card__video">${escapeHtml(bookmark.videoTitle)}</p>
      <div class="card__meta">
        <span class="card__time">${escapeHtml(bookmark.formattedTimestamp)}</span>
        <div class="card__progress"><div class="card__progress-fill" style="width:${pct}%"></div></div>
      </div>
      <button class="btn btn--secondary btn--block" data-action="open">Open</button>
    `;

    card.querySelector('[data-action="open"]').addEventListener('click', () => openBookmark(bookmark));
    card.querySelector('[data-action="edit"]').addEventListener('click', () => startEditingCard(card, bookmark));
    card
      .querySelector('[data-action="delete"]')
      .addEventListener('click', () => confirmDeleteBookmark(bookmark));

    return card;
  }

  function startEditingCard(card, bookmark) {
    if (editingBookmarkId) return; // one edit at a time keeps this predictable
    editingBookmarkId = bookmark.id;

    const nameEl = card.querySelector('[data-role="name"]');
    const input = document.createElement('input');
    input.className = 'card__name-input';
    input.type = 'text';
    input.maxLength = 120;
    input.value = bookmark.bookmarkName;
    nameEl.replaceWith(input);
    input.focus();
    input.select();

    const finish = async (commit) => {
      editingBookmarkId = null;
      const newName = input.value.trim();
      if (commit && newName && newName !== bookmark.bookmarkName) {
        bookmark.bookmarkName = newName;
        await Storage.renameBookmark(bookmark.id, newName);
      }
      renderFilteredList();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  async function confirmDeleteBookmark(bookmark) {
    const proceed = await confirmModal(
      'Delete this bookmark?',
      `"${bookmark.bookmarkName}" will be removed permanently.`,
      'Delete'
    );
    if (!proceed) return;
    await Storage.deleteBookmark(bookmark.id);
    await renderLibrary();
  }

  async function openBookmark(bookmark) {
    const activeTab = await getActiveTab();
    const sameVideoIsActive =
      activeTab && YouTube.extractVideoId(activeTab.url) === bookmark.videoId;

    if (sameVideoIsActive) {
      try {
        const result = await chrome.tabs.sendMessage(activeTab.id, {
          type: 'SEEK_TO',
          seconds: bookmark.timestamp,
        });
        if (result?.ok) return;
      } catch {
        // fall through to opening a fresh tab below
      }
    }

    chrome.tabs.create({ url: YouTube.buildWatchUrl(bookmark.videoId, bookmark.timestamp) });
  }

  el.searchInput.addEventListener('input', renderFilteredList);

  // ---------------------------------------------------------------------
  // Modal (used for both duplicate-timestamp and delete confirmations)
  // ---------------------------------------------------------------------
  function confirmModal(title, message, confirmLabel) {
    el.modalTitle.textContent = title;
    el.modalMessage.textContent = message;
    el.modalConfirmBtn.textContent = confirmLabel;
    el.modalOverlay.hidden = false;

    return new Promise((resolve) => {
      const cleanup = (result) => {
        el.modalOverlay.hidden = true;
        el.modalCancelBtn.removeEventListener('click', onCancel);
        el.modalConfirmBtn.removeEventListener('click', onConfirm);
        resolve(result);
      };
      const onCancel = () => cleanup(false);
      const onConfirm = () => cleanup(true);
      el.modalCancelBtn.addEventListener('click', onCancel);
      el.modalConfirmBtn.addEventListener('click', onConfirm);
    });
  }

  // ---------------------------------------------------------------------
  // Misc
  // ---------------------------------------------------------------------
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ---------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------
  (async function init() {
    await initTheme();
    await updateLibraryCount();
    await initBookmarkPanel();
    // Default to the Library tab when there's nothing to bookmark right now,
    // so the user isn't stuck staring at an alert if they just want their list.
    if (el.stateReady.hidden) {
      switchTab('library');
    }
  })();
})();

/**
 * All bookmark persistence lives here, backed by chrome.storage.local.
 * No backend, no external database, per project scope.
 */
(function (global) {
  const YTB = global.YTB || (global.YTB = {});
  const STORAGE_KEY = 'bookmarks';

  /**
   * @returns {Promise<Array<object>>} every saved bookmark, most recent first.
   */
  async function getAllBookmarks() {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const bookmarks = Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY] : [];
    return [...bookmarks].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  /**
   * Finds an existing bookmark at (or within half a second of) the same
   * video and timestamp, so callers can warn before creating a duplicate.
   * @param {string} videoId
   * @param {number} timestampSeconds
   * @returns {Promise<object|null>}
   */
  async function findDuplicate(videoId, timestampSeconds) {
    const bookmarks = await getAllBookmarks();
    return (
      bookmarks.find(
        (b) => b.videoId === videoId && Math.abs(b.timestamp - timestampSeconds) < 1
      ) || null
    );
  }

  /**
   * Persists a new bookmark.
   * @param {object} bookmark
   * @returns {Promise<object>} the saved bookmark, including its generated id.
   */
  async function saveBookmark(bookmark) {
    const bookmarks = await getAllBookmarks();
    const record = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...bookmark,
    };
    bookmarks.push(record);
    await chrome.storage.local.set({ [STORAGE_KEY]: bookmarks });
    return record;
  }

  /**
   * Renames an existing bookmark. Timestamp and video info are untouched.
   * @param {string} id
   * @param {string} newName
   */
  async function renameBookmark(id, newName) {
    const bookmarks = await getAllBookmarks();
    const next = bookmarks.map((b) => (b.id === id ? { ...b, bookmarkName: newName } : b));
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
  }

  /**
   * Deletes a bookmark by id.
   * @param {string} id
   */
  async function deleteBookmark(id) {
    const bookmarks = await getAllBookmarks();
    const next = bookmarks.filter((b) => b.id !== id);
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
  }

  YTB.Storage = { getAllBookmarks, findDuplicate, saveBookmark, renameBookmark, deleteBookmark };
})(window);

/**
 * YouTube URL helpers used by the popup to decide which UI state to show
 * *before* it ever tries to talk to a content script. This lets us avoid
 * messaging tabs we have no business messaging (other domains, chrome://
 * pages, YouTube pages with no specific video).
 */
(function (global) {
  const YTB = global.YTB || (global.YTB = {});

  const SUPPORTED_HOSTS = new Set(['www.youtube.com']);

  /**
   * Classifies a tab URL for the purposes of this extension.
   * @param {string|undefined} urlString
   * @returns {'watch'|'shorts'|'youtube-other'|'unsupported'}
   */
  function classifyUrl(urlString) {
    if (!urlString) return 'unsupported';

    let url;
    try {
      url = new URL(urlString);
    } catch {
      return 'unsupported';
    }

    if (!SUPPORTED_HOSTS.has(url.hostname)) return 'unsupported';

    if (url.pathname.startsWith('/watch')) {
      return url.searchParams.get('v') ? 'watch' : 'youtube-other';
    }

    if (url.pathname.startsWith('/shorts/')) return 'shorts';

    return 'youtube-other';
  }

  /**
   * Extracts the video ID from a YouTube watch or shorts URL.
   * @param {string} urlString
   * @returns {string|null}
   */
  function extractVideoId(urlString) {
    try {
      const url = new URL(urlString);
      if (url.pathname.startsWith('/watch')) return url.searchParams.get('v');
      if (url.pathname.startsWith('/shorts/')) {
        return url.pathname.split('/')[2] || null;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Builds a shareable watch URL that seeks to a given timestamp.
   * @param {string} videoId
   * @param {number} seconds
   * @returns {string}
   */
  function buildWatchUrl(videoId, seconds) {
    const wholeSeconds = Math.max(0, Math.round(seconds));
    return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${wholeSeconds}s`;
  }

  YTB.YouTube = { classifyUrl, extractVideoId, buildWatchUrl };
})(window);

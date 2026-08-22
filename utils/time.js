/**
 * Time formatting helpers.
 * Attaches to the shared window.YTB namespace so popup.js can use it
 * without a bundler or ES module setup (kept vanilla per project scope).
 */
(function (global) {
  const YTB = global.YTB || (global.YTB = {});

  /**
   * Formats a duration in seconds as "MM:SS", or "H:MM:SS" once it
   * reaches an hour or more.
   * @param {number} totalSeconds
   * @returns {string}
   */
  function formatSeconds(totalSeconds) {
    const safeSeconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const seconds = safeSeconds % 60;

    const mm = String(minutes).padStart(hours > 0 ? 2 : 1, '0');
    const ss = String(seconds).padStart(2, '0');

    return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  /**
   * Rounds a raw currentTime reading to the nearest whole second for
   * storage and duplicate-comparison purposes.
   * @param {number} rawSeconds
   * @returns {number}
   */
  function roundSeconds(rawSeconds) {
    return Math.round(Number(rawSeconds) || 0);
  }

  YTB.Time = { formatSeconds, roundSeconds };
})(window);

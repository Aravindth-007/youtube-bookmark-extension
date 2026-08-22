/**
 * Runs on https://www.youtube.com/* (isolated world).
 *
 * Deliberately self-contained rather than importing utils/youtube.js:
 * this is a different execution context than the popup, and duplicating
 * ~10 lines of URL parsing here is simpler and more robust than wiring up
 * a shared module across content-script/popup boundaries without a bundler.
 *
 * Because it reads `location` and the live `<video>` element fresh on every
 * request (rather than caching state from page load), it automatically
 * stays correct across YouTube's SPA navigations — no extra
 * navigation-event plumbing is needed for that requirement.
 */

function classifyCurrentPage() {
  const path = location.pathname;
  if (path.startsWith('/watch')) {
    const params = new URLSearchParams(location.search);
    return params.get('v') ? 'watch' : 'youtube-other';
  }
  if (path.startsWith('/shorts/')) return 'shorts';
  return 'youtube-other';
}

function getCurrentVideoId() {
  if (location.pathname.startsWith('/watch')) {
    return new URLSearchParams(location.search).get('v');
  }
  if (location.pathname.startsWith('/shorts/')) {
    return location.pathname.split('/')[2] || null;
  }
  return null;
}

function getCurrentVideoTitle() {
  // document.title is reliably up to date on SPA navigation and doesn't
  // depend on YouTube's ever-changing internal DOM/class names.
  return document.title.replace(/\s*-\s*YouTube\s*$/, '').trim();
}

function getVideoElement() {
  return document.querySelector('video.html5-main-video') || document.querySelector('video');
}

function readVideoState() {
  const pageType = classifyCurrentPage();

  if (pageType === 'shorts') {
    return { ok: false, reason: 'shorts-unsupported' };
  }

  if (pageType !== 'watch') {
    return { ok: false, reason: 'not-watch' };
  }

  const video = getVideoElement();
  if (!video || Number.isNaN(video.duration)) {
    return { ok: false, reason: 'no-video' };
  }

  return {
    ok: true,
    videoId: getCurrentVideoId(),
    videoTitle: getCurrentVideoTitle(),
    currentTime: video.currentTime,
    duration: video.duration,
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'GET_VIDEO_STATE') {
    sendResponse(readVideoState());
    return; // synchronous response, no need to keep the channel open
  }

  if (message?.type === 'SEEK_TO') {
    const video = getVideoElement();
    if (!video) {
      sendResponse({ ok: false, reason: 'no-video' });
      return;
    }
    video.currentTime = Number(message.seconds) || 0;
    sendResponse({ ok: true });
    return;
  }
});

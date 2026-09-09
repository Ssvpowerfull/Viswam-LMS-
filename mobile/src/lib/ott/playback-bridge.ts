export type PlaybackMessage = {
  type: 'ott-playback';
  event: 'play' | 'pause' | 'ended' | 'timeupdate';
  seconds?: number;
  duration?: number;
};

export function parsePlaybackMessage(raw: string): PlaybackMessage | null {
  try {
    const data = JSON.parse(raw);
    if (data?.type !== 'ott-playback' || !['play', 'pause', 'ended', 'timeupdate'].includes(data.event)) {
      return null;
    }
    if (data.event === 'timeupdate') {
      if (!Number.isFinite(data.seconds) || data.seconds < 0) return null;
      // HLS/Bunny often emit a valid position before duration is known.
      if (!Number.isFinite(data.duration) || data.duration < 0) data.duration = 0;
    }
    return data;
  } catch {
    return null;
  }
}

/** Runs inside a WebView containing an HTML5 video (including direct MP4 URLs). */
export const WEB_VIDEO_PROGRESS_SCRIPT = `
(function () {
  var video = document.querySelector('video');
  if (!video || video.dataset.ottProgressBound) return;
  video.dataset.ottProgressBound = 'true';
  function send(event) {
    if (!window.ReactNativeWebView) return;
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'ott-playback', event: event,
      seconds: video.currentTime,
      duration: isFinite(video.duration) ? video.duration : 0
    }));
  }
  ['play', 'pause', 'ended', 'timeupdate'].forEach(function (event) {
    video.addEventListener(event, function () {
      if (event === 'pause' || event === 'ended') send('timeupdate');
      send(event);
    });
  });
})();
true;
`;

/** Runs after the Player.js library and Bunny iframe are present. */
export const BUNNY_PROGRESS_SCRIPT = `
(function () {
  var player = new playerjs.Player(document.getElementById('bunny-player'));
  function send(event, value) {
    if (!window.ReactNativeWebView) return;
    var data = value;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (_) { return; }
    }
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'ott-playback', event: event,
      seconds: data && Number(data.seconds),
      duration: data && isFinite(Number(data.duration)) ? Number(data.duration) : 0
    }));
  }
  ['play', 'pause', 'ended', 'timeupdate'].forEach(function (event) {
    player.on(event, function (value) { send(event, value); });
  });
})();
`;

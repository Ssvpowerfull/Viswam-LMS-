# Watch Online playback fix — 1.0.5

Watch Online now has persistent play/pause, rewind 10 seconds, forward 10
seconds, a seek bar and elapsed/total time for MP4 and Bunny embeds. Back stays
visible outside the video, including when the pointer is inside an iframe.
The embedded player's own volume, quality and fullscreen controls remain available.

Two defects caused blank or inaccessible player screens:

- The fullscreen dialog forced layer 60 beneath the shared overlay at layer 150.
  It now inherits the shared dialog layer.
- Player.js listener cleanup sends `postMessage`. Running it after React removes
  the iframe throws because `contentWindow` is null, crashing the React tree.
  A callback ref now unsubscribes before removal; cleanup is idempotent and late
  events are ignored. This crash was reproduced in Electron and fixed.

Validation:

- `npm run test:ott-player` in `viswam-desktop` with the client Vite server at
  `127.0.0.1:5179`: real mouse input, native MP4 seeking/playback, local iframe
  using the real Player.js message protocol, persistent Back, close/reopen,
  Escape, offline playback and the existing watch-progress browser regression.
- The same runner with `--baseline` restores the old layer and fails the
  visibility check because the overlay covers the player, as expected.
- Existing `scripts/test-desktop-controls.cjs`: passed.
- `node --experimental-transform-types --test scripts/ott-watch-progress.test.ts`:
  all 20 passed, including seek rejection and progress persistence.
- Production desktop web bundle: passed.
- Windows installer and portable EXE: built successfully; packaged version and
  bundled seek controls verified.
- `npm run check` still reports 179 existing diagnostics elsewhere in the client;
  none are in the changed player files.

Tests use local media and a simulated streaming provider; authenticated playback
against the live Bunny service was not tested. Player controls follow the
[Bunny Player.js API](https://bunny.net/blog/introducing-player-js-support-for-bunny-stream-advanced-player-control-and-monitoring-api/).

Distribute `release/SkillHour-Setup-1.0.5.exe` or
`release/SkillHour-Portable-1.0.5-x64.exe`. Existing installations need the new
build because the desktop UI is bundled into the EXE. No backend change is needed.

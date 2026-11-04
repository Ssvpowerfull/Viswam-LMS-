# Microschedule and Videos visibility — 1.0.6

Document previews and video action dialogs use a light reading surface with dark
titles and text, even when the desktop shell uses its dark theme. Local colour
tokens prevent desktop theme remapping from darkening the preview or leaving
white headings on white paper. The YouTube preview now inherits the shared
dialog layer instead of sitting beneath the dark overlay.

This release includes the fullscreen overlay and video playback fixes from 1.0.5.

Validation: `npm run test:media-visibility` in `viswam-desktop`, with the client
Vite server running at `127.0.0.1:5179`, checks the real learning-path dialogs in
the desktop dark theme. Native PDF preview, spreadsheet text, video actions,
YouTube dialog layering, native video, Back, Close and pointer cleanup passed.
Screenshots were inspected for readable titles, document colours and controls.
The YouTube iframe uses a local stand-in; no live account or cloud content is
needed for these display tests. The production desktop bundle also builds.

Install `release/SkillHour-Setup-1.0.6.exe` or use
`release/SkillHour-Portable-1.0.6-x64.exe` to receive the bundled display changes.

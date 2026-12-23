# Casting flow

Branch: `fix/omr-casting-dpad`. No production deploy.

## Student and Teacher

1. Sign in on Windows or Android.
2. Open a video from My Programs, Learning Paths, OTT Catalog, or Downloads.
3. Cast is shown only when the resolved school permission allows it.
4. The app calls `POST /api/{student|teacher|admin}/ott/cast/authorize` before discovery. A failed check hides the session.
5. The picker lists same-Wi-Fi Chromecast and Samsung DLNA devices, plus SkillHour TV receivers signed into the same account.
6. When a verified device id is reachable on the LAN, the LAN transport is used.
7. The TV plays from the current position, rewound 5 seconds on hand-off.
8. Play, pause, seek, volume, and mute stay on the sender. Local audio pauses while the TV is active.

## LAN

Chromecast and Samsung DLNA stay same-Wi-Fi only. Ordinary LAN TVs are not offered as cloud devices.

## Cloud

The SkillHour TV web app at `/tv/*` is the cloud receiver. It logs in with `receiver: true`, which keeps the phone or desktop session alive through a separate `receiverSessionId`.

1. Receiver requests `POST /api/ott/relay/ticket` with its own bearer token.
2. Receiver opens `wss://<api-host>/api/ott/relay` and registers presence.
3. Sender lists receivers for the same role, user, and school.
4. Sender sends `LOAD_MEDIA` with `contentId` and position. Media bytes are never sent on the socket.
5. The TV refreshes its own signed stream URL and plays directly from the CDN.
6. State and controls use `PLAY`, `PAUSE`, `SEEK`, `VOLUME`, `MUTE`, `STOP`, `REFRESH_SIGNED_URL`, `GET_STATUS`, and `DISCONNECT`.

Physical different-Wi-Fi playback needs a signed-in SkillHour TV and a backend host that upgrades WebSockets. That hardware path is pending.

## Windows offline

1. Open a downloaded video.
2. Press Cast. Electron starts a temporary LAN server for that one file.
3. The URL is `http://<lan-ip>:<port>/cast/<random>.mp4`.
4. The TV uses GET/HEAD and Range. The Downloads folder and filesystem path are not exposed.
5. Stop, close, logout cleanup, app close, and cast failure close the endpoint.

Offline casting is same-Wi-Fi only. A cloud receiver cannot fetch the Windows LAN URL from another network, and the relay does not carry video bytes.

Windows direct-link casting is unchanged. `OttWatchFromLink.tsx` was not modified.

## Screen protection matrix

| Screen protection | Allow casting | Result |
| --- | --- | --- |
| On | On | Protected local playback and authorized media casting |
| On | Off | Protected local playback, casting disabled |
| Off | On | Normal playback and authorized media casting |
| Off | Off | Normal playback, casting disabled |

Missing `allowCasting` keeps the previous rule: casting only when screen protection was off. Failed permission reads fail closed. Android `FLAG_SECURE` and Electron content protection stay tied to screen protection, not to casting.

# Casting security

## Authorization

- Cast start and active sessions call the backend authorize endpoint.
- Relay tickets are issued from the verified JWT. The client cannot choose another user id.
- Receiver discovery is bound to `role:userId:schoolId`.
- Commands are accepted only from an authenticated sender and forwarded only to a TV on the same account.
- Sequence numbers reject replay on one socket.
- Logout disconnects that user's relay sockets and can clear the receiver session.
- Casting permission is checked again on relay connect and on the relay heartbeat.

## Media

- Bunny signing secrets stay on the server.
- Stream embed tokens and CDN MP4/HLS URLs use the existing Bunny signing path. `expiresAt` is scheduling data; CDN enforcement still depends on the Bunny token configuration.
- Refresh re-checks school, role, content, and access before signing a new URL.
- Refresh does not call confirm-start and does not increment views.
- The TV receiver tries `/stream/refresh` before `/stream/request`, so an already-started view is not opened again.
- Signed URLs and API keys are not written to application logs by these changes.

## Windows offline

- Only the selected local file is served.
- The path contains an unpredictable token.
- Optional receiver-host filtering exists in the cast server; the current start path does not yet pin a discovered TV address.
- The endpoint closes on stop, player close, and app close.
- Offline licenses remain the existing desktop entitlement check in `resolveOttPlaybackFile`.

## Limits

- Screen mirroring is not enabled.
- An external TV display is not claimed to be screenshot-protected.
- Chromecast and Samsung DLNA cannot discover TVs on an unrelated network.
- Live Bunny account settings were not changed.

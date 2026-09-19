# Download casting and player recovery

Downloaded playback now casts the saved MP4 through the phone's local HTTP
server. It no longer prefers the original CDN URL, which could expire or require
internet connectivity. The server library is loaded through its TurboModule
entry point instead of being rejected by a legacy NativeModules check.

The local URL explicitly passes the offline Cast button and loader checks;
the usual LMS authentication URL policy remains in place for streaming.
The server supplies MP4 MIME and CORS headers, uses the actual file's parent
directory, and restricts requests to the selected file. Server start and stop
operations are serialized, including closing during startup. Refreshing a
library row does not restart the server. Closing the player stops its server;
keep the player open while casting a download.

The Android server chooses the Wi-Fi IPv4 address before other interfaces,
including when cellular data is also active. A non-routable loopback URL is
rejected. Phone and receiver must remain on the same reachable local network.
Receiver setup/session launch may still require an internet connection.

Player recovery preserves the paused state when a seek causes a transient
decoder error. The native player also checks its initial status after attaching
listeners so a quickly loaded local file does not lose its readiness callback
and recovery seek. These changes address observable code defects; the reported
phone-specific symptom and phone model have not yet been supplied.

The static-server dependency patch uses imported CMake targets for PCRE2 and
glob so Windows paths containing spaces build correctly. The optional
`scripts/limit-native-build.gradle` limits the app's native compiler jobs.

Validation: `node scripts/test-offline-cast.cjs` exercises local serving instead
of CDN fallback, TurboModule loading, concurrent preparation, file switching,
URL encoding, loopback rejection, closing during startup, and the Cast URL
policy. `node scripts/test-cast-discovery.cjs` exercises initialization,
permissions, and discovery. `node scripts/test-native-video-readiness.cjs`
exercises initial readiness, paused recovery, and EOF seeking. All three passed.
TypeScript reported zero diagnostics
in the six changed playback/Cast files, with 98 existing app-wide diagnostics.
The native server patch applied with patch-package and was checked against the
pristine 0.27.0 npm archive. Physical phone/TV testing is still required.

Release APK: `release/skillhour-1.1.12-v150-cast-abacus-usage.apk`.
The Android release build succeeded and the APK's version and v2 signature
were verified. It includes ARM32 and ARM64 native libraries. The project uses
its development signing key for this test APK; a production installation with
a different signing certificate cannot accept it as an update.

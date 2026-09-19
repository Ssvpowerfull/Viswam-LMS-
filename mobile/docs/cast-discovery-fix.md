# Google Cast discovery fix

The supplied recording shows the native Cast picker searching and then reporting
"No devices available". The recording does not establish which receiver is on
the network or whether the installed APK matches the current source.

MainActivity now initializes RNGCCastContext after super.onCreate, as required
by the library setup, so Cast can observe the foreground Activity lifecycle.
The existing permissions plugin also generates this initialization on prebuild.

react-native-google-cast 4.9.1 implements Android startDiscovery as a no-op and
isRunning as an unconditional true. The versioned patch now requests MediaRouter
discovery, reports listener state, releases the callback on pause, and reattaches
on resume. Failed initialization no longer marks the listener as attached.
Refresh explicitly invokes the patched startDiscovery. Concurrent runtime
permission requests share one pending promise.

The device picker opens even if the video's cast URL is not ready; the existing
media loader sends it when available. This remains direct Google Cast playback.
No screen-mirroring option or new receiver protocol was added.

## Verification on 2026-09-18

- Cast prebuild, permission concurrency, resume and forced discovery tests passed.
- patch-package successfully applied the persisted 4.9.1 patch.
- Native `:app:compileDebugKotlin` and
  `:react-native-google-cast:compileDebugJavaWithJavac` passed together.
- TypeScript reported zero diagnostics in the three changed Cast TypeScript
  files and 98 diagnostics across the existing app. Project-wide validation
  is not clean.
- The release APK 1.1.12 (150) was packaged with the offline-cast and Abacus
  tracking updates. Android signature verification passed. It was not installed
  on a physical receiver/phone; compilation does not establish receiver discovery.

Validation: run `node scripts/test-cast-discovery.cjs` and apply the versioned
patch with patch-package. Compile both the app Kotlin and Cast library Java.
A new native APK must be installed; these changes cannot fix an already
installed APK without an update. Physical-device acceptance requires a known
Google Cast receiver: open the picker, select it, confirm playback and controls,
then background/resume and repeat. Also test a fresh permission request and a
picker opened while the media URL is still loading.

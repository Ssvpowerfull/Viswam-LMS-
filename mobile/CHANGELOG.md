# CHANGELOG — Android TV Compatibility

All changes for **SkillHour by Viswam Edutech** (`mobile/`) to support Android TV / Google TV while keeping full phone and tablet compatibility.

---

## Summary

This release adds Google Play–ready Android TV support: Leanback launcher, optional hardware declarations, TV banner, D-pad navigation, 10-foot UI, TV home rows, remote-aware login and video playback, and performance-tuned horizontal lists.

**Backward compatibility:** Phone and tablet layouts are unchanged. TV behavior activates only when `Platform.isTV` is `true` (Android TV / Google TV devices and emulators).

---

## AndroidManifest.xml

**File:** `mobile/android/app/src/main/AndroidManifest.xml`

| Change | Why |
|--------|-----|
| `<uses-feature android:name="android.software.leanback" android:required="false"/>` | Declares Leanback (Android TV) support so the app can appear in the TV section on Google Play without excluding phones. |
| `<uses-feature android:name="android.hardware.touchscreen" android:required="false"/>` | **Required by Play Store for TV.** TVs have no touchscreen; marking it optional prevents install filtering on TV devices. |
| `<uses-feature android:name="android.hardware.faketouch" android:required="false"/>` | Same as above — some merged libraries imply touch; explicitly optional for TV eligibility. |
| `<uses-feature android:name="android.hardware.microphone" android:required="false"/>` | App requests `RECORD_AUDIO` for some Expo modules; TV devices may lack a mic — must be optional for TV listing. |
| Combined `LAUNCHER` + `LEANBACK_LAUNCHER` in one `<intent-filter>` on `MainActivity` | Shows the app on both phone launchers and Android TV home screen. |
| `android:banner="@drawable/tv_banner"` on `<application>` | **Required TV banner** for Leanback launcher and Play Console TV assets (320×180 dp). |

---

## Expo config plugin (prebuild persistence)

**File:** `mobile/tv/withAndroidTv.js`

The plugin now mirrors all manifest TV requirements so `npx expo prebuild --platform android` does not remove them:

- Leanback, touchscreen, faketouch, microphone → `required="false"`
- Merges `LEANBACK_LAUNCHER` into the existing `MAIN`/`LAUNCHER` filter (avoids duplicate activity entries)
- Sets `android:banner="@drawable/tv_banner"` on the application node
- When `EXPO_ANDROID_TV=1` (EAS `android-tv` profile), locks `MainActivity` to `sensorLandscape`

**Why:** Expo prebuild regenerates native projects; the plugin keeps TV metadata in sync with source control.

---

## TV banner asset

**File:** `mobile/android/app/src/main/res/drawable/tv_banner.xml`

- Vector drawable placeholder at **320×180 dp** with SkillHour brand colors
- Replace with a branded PNG/WebP in production if desired (`res/drawable-nodpi/tv_banner.png`)

---

## React Native TV changes

### Device detection

**File:** `mobile/src/hooks/useDeviceFormFactor.ts`

- Uses `Platform.isTV` for `'tv'` form factor (unchanged)
- Adds `fontScale`, `touchTarget`, and uses `TV.spacing` for TV padding

### TV theme (10-foot UI)

**File:** `mobile/src/theme/tv.ts`

Central constants for TV: focus colors, scale factor (~1.35×), card sizes, seek step (10s), button/input min heights.

### Focus system (Netflix-style)

**File:** `mobile/src/components/tv/TvFocusablePressable.tsx`

- Animated **scale** on focus
- **Glow border** + **shadow/elevation** on focus
- Syncs with on-screen TV pointer (`TvPointerContext`)
- Supports `hasTVPreferredFocus`, `nextFocusUp/Down/Left/Right`

### Horizontal rows

**File:** `mobile/src/components/tv/TvHorizontalRow.tsx`

- Lazy-loaded `FlatList` rows with `initialNumToRender`, `windowSize`, `removeClippedSubviews`
- Used for Featured-adjacent content on TV home

### TV login inputs

**File:** `mobile/src/components/tv/TvFocusTextInput.tsx`

- Explicit D-pad navigation: **Username ↓ Password ↓ Sign In**; Password
  **→ Show password**, then **↓ Sign In**
- Larger fonts and touch targets on TV
- Forwards `nextFocusUp` / `nextFocusDown` to both the focus wrapper and native
  `TextInput`; focus and blur callbacks are also forwarded so screens can
  coordinate explicit remote-navigation order

**File:** `mobile/src/components/auth/PremiumAuthExperience.tsx`

- When `Platform.isTV`: TV inputs, focusable buttons, scaled typography
- Phone/tablet login UI unchanged

### TV student home

**File:** `mobile/src/components/student/StudentTvHomeScreen.tsx`

TV home layout with horizontal scrolling rows:

1. **Featured** — hero card for top OTT video  
2. **Continue Watching** — recent OTT items  
3. **Categories** — unique subjects  
4. **Recently Added** — reversed catalog slice  
5. **My Learning** — assigned subjects  

**File:** `mobile/src/components/student/StudentDashboardScreen.tsx`

- Renders `StudentTvHomeScreen` when `isTv`; existing dashboard for phone/tablet

### Remote control hook

**File:** `mobile/tv/useAndroidTvRemote.ts`

Handles via the native Android activity event bridge + `BackHandler`:

| Key | Event |
|-----|--------|
| D-pad | `up`, `down`, `left`, `right` |
| Center / Select | `select` |
| Back | `BackHandler` |
| Play/Pause | `playPause` |
| Rewind / FF | `rewind`, `fastForward` |

Standard React Native 0.81 exposes `Platform.isTV` but does **not** ship the
`TVEventHandler` JavaScript module. `MainActivity.dispatchKeyEvent` therefore
forwards Android remote key-down events through `DeviceEventEmitter` as
`AndroidTvRemoteKey`. The hook retains a guarded `TVEventHandler` fallback for
future `react-native-tvos` / iOS use. Native key dispatch still calls `super`,
so normal Android D-pad focus movement is preserved.

The Expo config plugin applies the same Kotlin bridge during prebuild, preventing
`expo prebuild` from silently removing remote media-key support.

Wired into:

- `OttNativeApp.tsx` — back closes active playback on TV  
- `OttStreamPlayer.tsx` — back closes player  
- `ViswamNativeVideo.tsx` — play/pause, seek ±10s, select toggles playback  

### Video player (expo-video)

**File:** `mobile/src/components/ViswamNativeVideo.tsx`

- Uses **expo-video** (not react-native-video) — TV remote maps to `player.play()`, `pause()`, `currentTime` seek
- Exposes `togglePlayPause`, `seekBy` on component ref
- Distinguishes dedicated media **Play** and **Pause** keys instead of treating
  both as a toggle; center/Play-Pause toggles and left/right or rewind/fast
  forward seek by 10 seconds
- Native controls + `allowsFullscreen` retained for TV

**File:** `mobile/src/components/ott/OttStreamPlayer.tsx`

- Focusable back button (`TvFocusablePressable`)
- TV back via `useAndroidTvRemote`

### Existing TV infrastructure (unchanged, still used)

- `TvRoleTabBar.tsx` — D-pad tab bar with focus ring; used by student,
  teacher, admin, and now Super Admin tab layouts on TV
- `TvPointerContext.tsx` / `TvPointerOverlay.tsx` — on-screen pointer on TV  
- `OttNativeApp.tsx` — multi-column grid, TV tab buttons, and focus-ring
  wrappers for browse, thumbnails, stream, download, offline play, and delete
  actions
- `app-orientation.ts` — landscape on TV  

---

## Gradle changes

**No Gradle file modifications were required** for TV support.

Existing configuration already supports universal builds:

| Setting | Location | TV relevance |
|---------|----------|--------------|
| `reactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64` | `gradle.properties` | x86/x86_64 for TV emulators |
| `buildType: app-bundle` | `eas.json` → `production` | Single AAB for phones, tablets, and TV |
| `EXPO_ANDROID_TV=1` | `eas.json` → `android-tv` | Optional TV-focused APK with landscape lock |

**Build note:** Local Gradle requires `ANDROID_HOME` or
`android/local.properties` with `sdk.dir`. On Windows,
`@dr.pogodin/react-native-static-server` also requires the checkout path to
contain no spaces during its native Lighttpd CMake build; EAS uses a space-free
checkout path. CI/EAS Build provides the Android SDK automatically.

```bash
# Store AAB (phones + tablets + TV)
cd mobile && eas build --platform android --profile production

# Optional TV landscape APK
cd mobile && eas build --platform android --profile android-tv
```

---

## Google Play requirements checklist

| Requirement | Status |
|-------------|--------|
| Leanback feature declared (not required) | ✅ |
| Touchscreen not required | ✅ |
| Faketouch not required | ✅ |
| Microphone not required | ✅ |
| LEANBACK_LAUNCHER intent | ✅ |
| TV banner (`android:banner`) | ✅ |
| App runs on phone/tablet unchanged | ✅ |

**Play Console:** Enable Android TV form factor, upload TV screenshots, and use the production AAB.

---

## Files added

- `mobile/android/app/src/main/res/drawable/tv_banner.xml`
- `mobile/src/theme/tv.ts`
- `mobile/src/components/tv/TvHorizontalRow.tsx`
- `mobile/src/components/tv/TvFocusTextInput.tsx`
- `mobile/src/components/student/StudentTvHomeScreen.tsx`
- `mobile/CHANGELOG.md`

## Files modified

- `mobile/android/app/src/main/AndroidManifest.xml`
- `mobile/tv/withAndroidTv.js`
- `mobile/tv/useAndroidTvRemote.ts`
- `mobile/android/app/src/main/java/com/akhilesh26/viswamlms/MainActivity.kt`
- `mobile/src/components/tv/TvFocusablePressable.tsx`
- `mobile/src/hooks/useDeviceFormFactor.ts`
- `mobile/src/components/auth/PremiumAuthExperience.tsx`
- `mobile/src/components/student/StudentDashboardScreen.tsx`
- `mobile/src/components/ViswamNativeVideo.tsx`
- `mobile/src/components/ott/OttStreamPlayer.tsx`
- `mobile/src/components/ott/OttNativeApp.tsx`

---

## Testing on Android TV

1. Create an Android TV emulator (Android Studio → TV device, API 34+).  
2. Build and install: `eas build --platform android --profile preview` or local debug APK.  
3. Verify: app icon on TV launcher, D-pad login, home rows, OTT playback, back button.  
4. Confirm phone build: install same AAB/APK on phone — portrait login and mobile dashboard unchanged.

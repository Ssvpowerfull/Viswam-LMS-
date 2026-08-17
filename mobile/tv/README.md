# SkillHour — Android TV

Android TV uses the **Expo / React Native** app (`mobile/`), not the web WGT/IPK packages.

```text
mobile/                 Expo app (phone + tablet + TV layouts)
mobile/tv/              Android TV config + docs
```

## What already works

- `useDeviceFormFactor` — `tv` when `Platform.isTV` (tablets stay `tablet`)
- `OttNativeApp` — multi-column grid on TV
- Landscape orientation on tablets/TVs (`app-orientation.ts`) — TVs auto-lock landscape; phones stay portrait
- `TvRoleTabBar` — D-pad focus ring; hides stack routes with `href: null`
- Optional TV-only APK: `eas build --platform android --profile android-tv` (fixed landscape; Android 13+ TV uses reverseLandscape)

## Enable Android TV launcher

The config plugin `mobile/tv/withAndroidTv.js` is registered in `app.config.ts`. It adds:

- `LEANBACK_LAUNCHER` intent (TV home screen icon) merged with phone `LAUNCHER`
- `android.software.leanback`, touchscreen, faketouch, microphone → not required
- `android:banner="@drawable/tv_banner"` (320×180 placeholder in `res/drawable/`)

## Build Android TV APK

```bash
cd mobile
eas build --platform android --profile production
```

Install on Android TV / Google TV via USB sideload or Play Store (Android TV category).

## Remote control (React Native)

Use `mobile/tv/useAndroidTvRemote.ts` in OTT screens for D-pad key handling.

## On-screen pointer (TV only)

When installed from Play Store on Android TV / Google TV (`Platform.isTV`), the app shows a
movable on-screen pointer:

- **USB mouse / air mouse** — pointer follows movement
- **D-pad / remote** — pointer snaps to focused controls (tab bar, OTT tabs, etc.)

Phones and tablets are unchanged. Use `TvFocusablePressable` on new TV focus targets so the
pointer follows D-pad focus.

## Samsung + LG

Use `client/tv/` web build — see `client/tv/README.md`.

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
- `android:banner="@drawable/tv_banner"` (320×180, `res/drawable-xhdpi/`)

## Launcher assets (Play TV quality)

`assets/App icon.jpeg` is the artist source. Everything else is generated:

```bash
python mobile/scripts/generate-tv-banner.py
```

It strips the artwork's white tile / JPEG-black corners, then re-composites the
mark **full bleed** on the brand gradient. Play rejects a launcher icon that
leaves empty margins ("Your icon does not fill the entire icon space"), so the
mark spans 92% of the square and every pixel is painted. Outputs land in
`assets/tv/` (the prebuild-safe source of truth), `assets/images/`,
`store/android-tv/`, and `android/app/src/main/res/`.

`withAndroidTv.js` copies `assets/tv/` into `res/` on every prebuild and the
`assertAndroidTvLauncherAssets` Gradle task fails the build if the banner is not
exactly 320×180, the xhdpi icon not 512×512, or adaptive-icon XML/WebP survives.

## Build Android TV APK

```bash
cd mobile
eas build --platform android --profile production
```

Install on Android TV / Google TV via USB sideload or Play Store (Android TV category).

## Remote control (React Native)

Use `mobile/tv/useAndroidTvRemote.ts` in OTT screens for D-pad key handling.

## D-pad focus validation

Use `TvFocusablePressable` for TV buttons and cards, and `TvFocusTextInput` for
editable fields. The green border, glow, and scale identify the selected control
and remain visible until focus moves. Focus styling must not depend on the
optional pointer overlay.

On an Android TV device or emulator, use only the remote to check login fields,
home cards, navigation tabs, OTT filters and cards, downloads, player controls,
and error/retry actions. Move in all four directions, confirm each selected
control has a visible highlight, wait over five seconds, then press OK. Check
that the old highlight clears and disabled controls are skipped.

## On-screen pointer (TV only)

When installed from Play Store on Android TV / Google TV (`Platform.isTV`), the app shows a
movable on-screen pointer:

- **USB mouse / air mouse** — pointer follows movement
- **D-pad / remote** — pointer snaps to focused controls (tab bar, OTT tabs, etc.)

Phones and tablets are unchanged. Use `TvFocusablePressable` on new TV focus targets so the
pointer follows D-pad focus.

## Samsung + LG

Use `client/tv/` web build — see `client/tv/README.md`.

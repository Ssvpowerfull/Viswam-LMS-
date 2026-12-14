# Expo SDK 58: what moving from SDK 57 needs (check only, 14 Dec 2026)

The project stays on SDK 57 for this release. The tester APK is a standalone build and does not use Expo Go.

## Why the error appears

Expo Go on the App Store only runs the newest SDK (58). An iPhone cannot install an older Expo Go.
**SkillHour cannot run fully in Expo Go anyway.** Casting (`react-native-google-cast`), the offline cast
server (`@dr.pogodin/react-native-static-server`) and the patched native modules need a development build.
So even on SDK 58, Expo Go would show only part of the app.

Ways to test on a phone today:

| Phone | How |
|---|---|
| Android | Install the SkillHour APK (no Expo Go needed). For live reload: a development build (`eas.json` profile `development`) |
| iPhone | A development build (needs an Apple developer account and EAS or a Mac), or the iOS simulator on a Mac |

## What the upgrade to 58 involves

| Area | SDK 57 (now) | SDK 58 |
|---|---|---|
| React Native | 0.86 | 0.88 |
| React | 19.2.3 | 19.3.0 |
| Node (minimum) | 22.13 | 22.13 (no change) |

Steps:

1. `npx expo install expo@~58.0.0 --fix`, then `npx expo install --check` until clean.
2. Regenerate the native Android project: `npx expo prebuild --clean -p android`. `android/` is committed, so review the diff.
   iOS gets a new `SceneDelegate`; prebuild creates it.
3. Patch files are tied to exact versions and must be redone or dropped:
   `expo-screen-capture+57.0.2`, `expo-video+57.0.3`, `react-native-google-cast+4.9.1`, `@dr.pogodin/react-native-static-server+0.27.0`.
4. Third-party native modules must support RN 0.88 (check each release note):
   `react-native-google-cast` (casting; highest risk), `@dr.pogodin/react-native-static-server`, `@dr.pogodin/react-native-fs`,
   `react-native-worklets`, `react-native-screens`, `react-native-gesture-handler`, `react-native-svg`, `react-native-webview`,
   `@react-native-async-storage/async-storage`. `hermes-compiler` is pinned and must match RN 0.88.
5. Expo Router breaking changes (removed: `initialRouteName`, the Screen `redirect` prop, nested `navigation.navigate`,
   `expo-router/head`, `withLayoutContext`). **This codebase uses none of them, so no router code changes.**
6. Retest on devices: casting to Chromecast and TV, offline cast, OMR camera scan, video, notifications.

Estimate: 1–2 days, mostly native-module compatibility and the device retest. Casting is the main risk.

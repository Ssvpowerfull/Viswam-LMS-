# Android Instrumentation Tests (Espresso) — Firebase Test Lab

Package: `com.akhilesh26.viswamlms`

## Test classes

| Class | Role | Verifies |
|-------|------|----------|
| `SuperAdminLoginInstrumentedTest` | Super Admin | Login → Dashboard tab → logout |
| `SchoolAdminLoginInstrumentedTest` | School Admin | Login → Dashboard/Periods → Account → logout |
| `StudentLoginInstrumentedTest` | Student | Login → native dashboard → OTT tab → logout |
| `TeacherLoginInstrumentedTest` | Teacher | Login → OTT tab → Home → logout |

Credentials live in `TestCredentials.kt`. Login uses Espresso `contentDescription` hooks:

- `email_input`, `password_input`, `login_button` (from `mobile/app/login.tsx`)

## Prerequisites

**JDK 17+** is required (Expo 54 / Gradle 8.14 will fail on old Java 8).

Your error `SSLException: protocol_version` means the system Java is too old to download Gradle.

```powershell
winget install Microsoft.OpenJDK.17
$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-17.0.19.10-hotspot"
$env:Path = "$env:JAVA_HOME\bin;" + $env:Path
java -version
```

**Android SDK** is also required (`ANDROID_HOME` or Android Studio installed).

Or skip local builds and use EAS cloud: `eas build --platform android --profile instrumentation`

## 1. Generate native Android project

```bash
cd mobile
npx expo prebuild --platform android
```

## 2. Install tests + Gradle dependencies

**Windows**

```powershell
cd mobile
.\scripts\setup-android-instrumentation.ps1
```

**macOS / Linux**

```bash
cd mobile
mkdir -p android/app/src/androidTest/java/com/akhilesh26/viswamlms
cp android-test/java/com/akhilesh26/viswamlms/*.kt android/app/src/androidTest/java/com/akhilesh26/viswamlms/
# Append android-test/gradle/instrumentation-dependencies.gradle to android/app/build.gradle
```

## 3. Build APKs

**Windows (script)**

```powershell
cd mobile
.\scripts\build-instrumentation-apks.ps1
```

**Gradle directly**

```bash
cd mobile/android

# Debug (local device / emulator)
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest

# Release (Firebase Test Lab — recommended)
./gradlew :app:assembleRelease :app:assembleReleaseAndroidTest
```

**Output paths**

| APK | Path |
|-----|------|
| App under test | `android/app/build/outputs/apk/release/app-release.apk` |
| Instrumentation test | `android/app/build/outputs/apk/androidTest/release/app-release-androidTest.apk` |

Debug variants:

- `android/app/build/outputs/apk/debug/app-debug.apk`
- `android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk`

## 4. Run locally on connected device/emulator

```bash
cd mobile/android
./gradlew :app:connectedDebugAndroidTest
```

Run a single test class:

```bash
./gradlew :app:connectedDebugAndroidTest \
  -Pandroid.testInstrumentationRunnerArguments.class=com.akhilesh26.viswamlms.SuperAdminLoginInstrumentedTest
```

## 5. Firebase Test Lab (instrumentation)

```bash
gcloud firebase test android run \
  --type instrumentation \
  --app mobile/android/app/build/outputs/apk/release/app-release.apk \
  --test mobile/android/app/build/outputs/apk/androidTest/release/app-release-androidTest.apk \
  --device model=Pixel6,version=33,locale=en,orientation=portrait \
  --timeout 30m \
  --environment-variables clearPackageData=true
```

Or upload both APKs in Firebase Console → Test Lab → **Instrumentation test**.

## 6. EAS build (optional)

Add to `eas.json` and run on EAS if you do not build locally:

```json
"instrumentation": {
  "extends": "production",
  "android": {
    "gradleCommand": ":app:assembleRelease :app:assembleReleaseAndroidTest"
  }
}
```

```bash
eas build --platform android --profile instrumentation
```

## Requirements

- Login screen **testID** hooks must be in the APK (see `mobile/app/login.tsx`).
- Student home uses native `StudentDashboardScreen` for dashboard + logout automation.
- Tests need network access to `http://206.189.179.75:5000` (production API in EAS profile).

## npm scripts

```bash
npm run android:prebuild          # expo prebuild --platform android
npm run android:setup-tests       # copy tests + patch Gradle
npm run android:build-test-apks   # assembleRelease + assembleReleaseAndroidTest
```

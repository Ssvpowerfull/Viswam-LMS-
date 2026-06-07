# Firebase Test Lab — VISWAM LMS

Package: `com.akhilesh26.viswamlms`

## Robo scripts (exploratory)

See `viswam-lms-robo-script.json` — uses `resourceId` selectors on login fields.

## Instrumentation tests (Espresso — recommended)

Full login → dashboard → logout tests live in **`../android-test/`**.

```powershell
cd mobile
npx expo prebuild --platform android
.\scripts\setup-android-instrumentation.ps1
.\scripts\build-instrumentation-apks.ps1
```

See **`../android-test/README.md`** for Gradle commands and Firebase upload steps.

## Test accounts

| Role | Email | Password |
|------|-------|----------|
| Super Admin | amenityforge@gmail.com | Amenity |
| School Admin | akhileshsamayamanthula@gmail.com | Password123 |
| Student | student@abacus.com | 123456789 |
| Teacher | teacher@abacus.com | 123456789 |

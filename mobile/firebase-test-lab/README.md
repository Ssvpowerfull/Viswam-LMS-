# Firebase Test Lab — VISWAM LMS

Package: `com.akhilesh26.viswamlms`

## Important: rebuild APK after testID changes

Login/home screens now expose stable selectors. **You must rebuild and upload a new APK** before re-running Robo — the old APK does not contain `email_input`, `password_input`, or `login_button` resource IDs.

```bash
cd mobile
eas build --platform android --profile preview
# or: npx expo prebuild && cd android && ./gradlew assembleRelease
```

## Login selectors (React Native testID → Android resourceId)

| testID | Android resourceId | accessibilityLabel |
|--------|-------------------|-------------------|
| `email_input` | `com.akhilesh26.viswamlms:id/email_input` | `email_input` |
| `password_input` | `com.akhilesh26.viswamlms:id/password_input` | `password_input` |
| `login_button` | `com.akhilesh26.viswamlms:id/login_button` | `login_button` |
| `login_screen_title` | `com.akhilesh26.viswamlms:id/login_screen_title` | — |
| `login_error_message` | `com.akhilesh26.viswamlms:id/login_error_message` | `login_error_message` |
| `home_login_button` | `com.akhilesh26.viswamlms:id/home_login_button` | `home_login_button` |
| `home_get_started_button` | `com.akhilesh26.viswamlms:id/home_get_started_button` | `home_get_started_button` |

Robo script uses **resourceId** (primary) — not `groupViewChildPosition` or className-only selectors.

## Run Robo test

```bash
gcloud firebase test android run \
  --type robo \
  --app path/to/your-new.apk \
  --robo-script viswam-lms-robo-script.json \
  --device model=Pixel6,version=33,locale=en,orientation=portrait \
  --timeout 30m
```

## Test accounts

| Role | Email | Password |
|------|-------|----------|
| Super Admin | amenityforge@gmail.com | Amenity |
| School Admin | akhileshsamayamanthula@gmail.com | Password123 |
| Student | student@abacus.com | 123456789 |
| Teacher | teacher@abacus.com | 123456789 |

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Failed on action 5–7 (text input) | Old APK without testIDs — rebuild |
| `ELEMENT_NOT_FOUND` on `email_input` | Same — upload new build |
| Stuck in ELEMENT_INPUT loops | Use updated script (resourceId selectors) |
| Login works but tabs fail | Network/API timeout — increase `WAIT` after login |

# OTT usage reporting

The super-admin school report uses the selected UTC calendar month for download counts, distinct downloaded videos, stream views, distinct streamed videos, last activity dates, monthly watch snapshots, and quota usage. Explicitly labeled all-time download totals remain all-time.

Each student or teacher login opens its own report with distinct downloads, per-video combined/stream/download percentages, and watched/completed counts divided by the entire currently accessible video catalog. Current access follows the existing class, subject, product, publishing schedule, and school rules. Historical activity outside that catalog remains visible without increasing the progress denominator. This endpoint requires Analytics permission and verifies the login belongs to the requested school.

Stream starts now retain monthly counters independently of view-limit counters. Legacy totals are assigned to a month only if their creation and last-view dates both fall within that month. Records spanning months, or lacking dates, produce a partial-history notice in the screen and exports; their lifetime totals are never presented as selected-month usage. Counts represent retained records: previous quota resets that deleted download entitlements cannot be reversed by this change.

Watch progress records retain optional per-mode and per-month snapshots. Missing older mode percentages display as unavailable. Failed playback updates are saved locally per login/session/day and retried when online or when the app resumes. Cumulative session receipts make retries idempotent in both the video progress record and daily activity ledger. Delayed sync uses the original viewing date. Data never recorded before these fixes cannot be reconstructed.

Deploy the backend before updated web/desktop/mobile clients so cumulative offline receipts are understood before clients start sending them. No production data migration or historical backfill is performed automatically.

## Verification

From the repository root:

```powershell
node backend/scripts/test-ott-user-detail.mjs
node --experimental-transform-types --test scripts/ott-watch-progress.test.ts scripts/ott-progress-outbox.test.ts
$env:TEST_MONGOD_PATH = 'C:/Program Files/MongoDB/Server/8.3/bin/mongod.exe'
node backend/scripts/test-ott-monthly-usage.mjs
```

The MongoDB test creates its own temporary local server/database and checks historical month isolation, concurrent stream updates, offline retries, original-date attribution, and a 701-video teacher/student catalog. It never reads an application database. Set `TEST_MONGOD_PATH` to another installed MongoDB executable when needed.

With the client Vite server running, open `/tests/ott-watch-progress.browser.html` and `/tests/ott-user-detail.browser.html`. These use the real React player/report components and export builders with simulated player events and synthetic API responses. The latter checks login opening, mode percentages, filters, retry, month changes, stale-response protection, and CSV/Excel values.

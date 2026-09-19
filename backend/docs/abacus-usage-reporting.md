# Abacus usage on mobile and desktop

Abacus usage shares the existing authenticated module start/heartbeat/end
protocol. Mobile starts report `clientPlatform: mobile`; the Electron EXE
reports `desktop`; ordinary browser starts report `web`. The server validates
the platform label and stores it on each usage session. User identity and school
scope still come from the verified login, never from the submitted platform.

Each credited interval increments both the daily active total and its platform
counter. The server's bounded intervals, sequence checks, and ownership rules
remain in place. Mobile touch activity now retries starting a session when no
session exists, including after a failed start request.

Super Admin → Analytics → Module Usage shows the mobile, desktop, web, and
unspecified durations beside every module in both desktop layouts. Choose
Abacus (all practice) to include the hub, digital practice/assessment, and
physical practice. Existing date, school, role, and user filters still apply.
CSV and Excel exports include platform seconds for modules and users. Detailed
session API responses include `clientPlatform`.

Existing records cannot identify their original device. Reports preserve their
time under unspecified. The rebuild script preserves platform counters when
available; no production rebuild or database write was run for this change.

The backend must be deployed/restarted along with the updated desktop/web
client and APK. Installing only the APK does not update the live reporting API.
Tracking needs a reachable API; this change does not invent time for disconnected
usage. Session ownership prevents simultaneous devices in the same module from
adding duplicate user time.

Validation:

- `node scripts/test-abacus-platform-usage.mjs` (backend): real service protocol
  through in-memory model adapters; mobile/desktop/web/unknown credits across
  all Abacus modules, duplicate rejection, final end credit, report totals.
- `node scripts/verify-module-usage.mjs --offline` (backend): 53 checks passed.
- `node scripts/test-module-usage-platform.cjs` (client): EXE/browser tagging,
  Abacus routes, displayed durations, CSV and Excel platform totals.
- The changed client reporting/API files had no TypeScript diagnostics; the
  existing 188 client-wide diagnostics remain. The changed mobile usage files
  also had zero diagnostics (98 existing app-wide). The client production build
  and Android release APK build both succeeded.

Physical-device and deployed-API acceptance: use Abacus on a mobile phone, leave
the module, then use it on the desktop EXE under the same account. In Module
Usage, select that date and user and confirm both platform contributions and
the combined total. Repeat digital and physical practice, background/resume,
idle, and logout. Export CSV/Excel and compare their totals to the screen.

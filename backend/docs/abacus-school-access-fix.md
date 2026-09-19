# Abacus school access enforcement

The reported EXE screenshot shows a three-second Abacus session for the admin
of Shantiniketan School (SCCHA069). That record proves a tracked route visit;
it does not establish that a lesson or practice session was accessed. No live
school record was inspected or changed during this fix.

The tracker previously accepted any registered Abacus module without checking
entitlement, and the desktop admin hub/layout checked the admin role alone.
The server now rejects Abacus tracking starts for unlicensed school admins and
learners. Existing sessions stop crediting time when access is revoked, including
the final end interval. The EXE hub and layout also require Abacus product access.

Portal APIs now re-resolve current database permissions instead of trusting
cached product flags in a JWT. A student's old individual licensed product code
cannot override a school that lacks the Abacus product. Active LMS learners
must have an active profile of the correct role in their own explicitly linked
Abacus school. Legacy native Abacus accounts require an active profile and
school; schools linked to LMS must also retain their current school license.
Standalone schools explicitly provisioned in Abacus management remain supported.
Database errors propagate to Express rather than granting access.

Frontend checks no longer infer Abacus identity from a URL, and explicit access
denial takes precedence over a legacy product-line label. Authorized accounts
and licensed school admins remain supported.

Deploy the backend update and install the rebuilt EXE 1.0.3. Backend enforcement
also applies to existing mobile installations. Existing historical report rows,
including the screenshot's three seconds, are preserved; this patch does not
erase historical time or guess which old entries were unauthorized.

Validation: backend `scripts/test-abacus-access.mjs` exercises school denial,
authorized learners, profile scope, inactive schools/admins, stale JWT claims,
native linked accounts, denied admin usage starts, and revoked heartbeat/end
credit. Client `scripts/test-abacus-access.cjs` checks direct URL inference,
unlicensed admins, explicit denial, and authorized learners. The usage protocol,
report export tests, and 53 offline registry/time checks also passed. No live
production entitlement changes were made.

The client production build and both Windows packages succeeded. EXE 1.0.3
was verified to contain the rebuilt JavaScript assets and bundled-web config.
Client TypeScript still reports 188 existing diagnostics, including the
preexisting navigation-item type and Set compilation-target diagnostics in two
files touched by this fix. No new access-related diagnostic was introduced.

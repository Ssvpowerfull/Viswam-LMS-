import test from 'node:test';
import assert from 'node:assert/strict';
import { assertOttServeAllowed } from '../services/ottDownloadService.js';
import { mergeOttRestrictions } from '../services/ottRestrictionService.js';

// These cases throw before the entitlement lookup, so no database is needed.
const refused = (r) => assert.rejects(assertOttServeAllowed('u', 'c', r), (e) => e.status === 403);

test('the download file route refuses when the school has downloads off (S-2)', async () => {
  await refused({ ...mergeOttRestrictions(null), downloadsEnabled: false, features: { downloads: false } });
  await refused({ ...mergeOttRestrictions(null), status: 'suspended' });
  await refused({ ...mergeOttRestrictions(null), mode: 'stream' });
});

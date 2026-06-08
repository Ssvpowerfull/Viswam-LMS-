import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const files = [
  'backend/routes/student.js',
  'backend/index.js',
  'backend/services/boardScope.js',
  'backend/services/student-dashboard-bootstrap.js',
  'backend/utils/adminLearningPathContent.js',
  'backend/controllers/adminController.js',
  'backend/services/productService.js',
  'backend/services/schoolService.js',
  'backend/controllers/superAdminController.js',
  'backend/scripts/seed-all-test-data.js',
];

for (const rel of files) {
  const file = path.join(root, rel);
  let c = fs.readFileSync(file, 'utf8');
  const orig = c;
  c = c.replace(/\.select\(([^)]*)isVishwamEduExclusive/g, '.select($1isAsliPrepExclusive');
  c = c.replace(/\.populate\(([^)]*)isVishwamEduExclusive/g, '.populate($1isAsliPrepExclusive');
  c = c.replace(
    /'board curriculumBoard isVishwamEduExclusive'/g,
    "'board curriculumBoard isAsliPrepExclusive'",
  );
  c = c.replace(/(school|admin|adminUser)\.isVishwamEduExclusive\s*=/g, '$1.isAsliPrepExclusive =');
  c = c.replace(/isVishwamEduExclusive:\s*\{\s*\$ne/g, 'isAsliPrepExclusive: { $ne');
  c = c.replace(/userUpdate\.isVishwamEduExclusive/g, 'userUpdate.isAsliPrepExclusive');
  c = c.replace(/boardSyncFields\.isVishwamEduExclusive/g, 'boardSyncFields.isAsliPrepExclusive');
  c = c.replace(/isVishwamEduExclusive:\s*rawExclusive/g, 'isAsliPrepExclusive: rawExclusive');
  c = c.replace(/isVishwamEduExclusive:\s*exclusive/g, 'isAsliPrepExclusive: exclusive');
  c = c.replace(/isVishwamEduExclusive:\s*true/g, 'isAsliPrepExclusive: true');
  if (c !== orig) {
    fs.writeFileSync(file, c);
    console.log('fixed', rel);
  }
}

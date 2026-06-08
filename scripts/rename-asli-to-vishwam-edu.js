/**
 * One-off rename: Vishwam Edu → Vishwam Edu (code + URLs + labels).
 * Keeps Mongo field isVishwamEduExclusive and board ASLI_EXCLUSIVE_SCHOOLS for DB compat.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const skipDirs = new Set([
  'node_modules',
  '.git',
  'android',
  'ios',
  '.expo',
  'dist',
  'build',
  'agent-transcripts',
]);

const keepDbFieldFiles = new Set([
  path.normalize('backend/models/User.js'),
  path.normalize('backend/models/School.js'),
  path.normalize('backend/constants/vishwamEdu.js'),
]);

const replacements = [
  [/resolveIsVishwamEduExclusive/g, 'resolveIsVishwamEduExclusive'],
  [/filterContentsByBoardForVishwamEdu/g, 'filterContentsByBoardForVishwamEdu'],
  [/vishwamEduContent/g, 'vishwamEduContent'],
  [/VishwamEduContentPage/g, 'VishwamEduContentPage'],
  [/VishwamEduContent/g, 'VishwamEduContent'],
  [/vishwam-edu-content/g, 'vishwam-edu-content'],
  [/vishwamEdu\b/g, 'vishwamEdu'],
  [/Vishwam Edu/g, 'Vishwam Edu'],
  [/Vishwam Edu/g, 'Vishwam Edu'],
  [/Vishwam Edu/g, 'Vishwam Edu'],
  [/vishwam edu/g, 'vishwam edu'],
  [/vishwam edu/g, 'vishwam edu'],
  [/non–Vishwam Edu/g, 'non–Vishwam Edu'],
  [/non-Vishwam Edu/g, 'non-Vishwam Edu'],
  [/isVishwamEduExclusive/g, 'isVishwamEduExclusive'],
  [/Vishwam Edu hub/g, 'Vishwam Edu hub'],
  [/Vishwam Edu/g, 'Vishwam Edu'],
];

function walk(dir, files = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, files);
    else if (/\.(ts|tsx|js|jsx|md)$/.test(ent.name)) files.push(p);
  }
  return files;
}

let changed = 0;
for (const file of walk(root)) {
  const rel = path.relative(root, file);
  const normalizedRel = path.normalize(rel);
  let content = fs.readFileSync(file, 'utf8');
  const orig = content;
  for (const [from, to] of replacements) {
    content = content.replace(from, to);
  }
  if (keepDbFieldFiles.has(normalizedRel)) {
    content = content
      .replace(/isVishwamEduExclusive:/g, 'isVishwamEduExclusive:')
      .replace(/doc\.isVishwamEduExclusive/g, 'doc.isVishwamEduExclusive')
      .replace(/u\?\.isVishwamEduExclusive/g, 'u?.isVishwamEduExclusive')
      .replace(/a\?\.isVishwamEduExclusive/g, 'a?.isVishwamEduExclusive');
  }
  if (content !== orig) {
    fs.writeFileSync(file, content);
    changed += 1;
    console.log('updated', rel);
  }
}
console.log(`Done. ${changed} files updated.`);

import test from 'node:test';
import assert from 'node:assert/strict';
import PathTopicFolder from '../models/PathTopicFolder.js';
import { findOrCreateFolderForChapter } from '../services/pathTopicFolderService.js';

// No database: stub the model calls the helper makes.
const chain = (v) => ({ sort: () => chain(v), select: () => chain(v), lean: async () => v, then: (r, j) => Promise.resolve(v).then(r, j) });
function stub(folders) {
  const seen = { find: null, created: null };
  PathTopicFolder.find = (q) => { seen.find = q; const re = new RegExp(q.name.$regex, q.name.$options); return chain(folders.filter((f) => re.test(f.name))); };
  PathTopicFolder.findOne = () => chain(null);
  PathTopicFolder.create = async (d) => { seen.created = d; return { _id: 'new', ...d }; };
  return seen;
}

test('uses the existing folder whatever the letter case, top level first', async () => {
  stub([{ _id: 'sub', name: 'Chapter 1 — Numbers', parentFolderId: 'p' }, { _id: 'top', name: 'chapter 1 — numbers', parentFolderId: null }]);
  const f = await findOrCreateFolderForChapter('MATH_WORKBOOK_G6', '  Chapter 1 — Numbers ');
  assert.equal(f._id, 'top');
});

test('creates a top-level folder named after the chapter when none exists', async () => {
  const seen = stub([]);
  const f = await findOrCreateFolderForChapter('MATH_WORKBOOK_G6', 'Chapter 2');
  assert.equal(f._id, 'new');
  assert.equal(seen.created.name, 'Chapter 2');
  assert.equal(seen.created.parentFolderId, null);
});

test('regex characters in the chapter name match literally', async () => {
  const seen = stub([{ _id: 'x', name: 'Chapter 1 (a+b)', parentFolderId: null }]);
  assert.equal((await findOrCreateFolderForChapter('MATH_WORKBOOK_G6', 'Chapter 1 (a+b)'))._id, 'x');
  assert.ok(!new RegExp(seen.find.name.$regex, 'i').test('Chapter 1 (aab)'));
});

test('no chapter or product means no folder', async () => {
  stub([]);
  assert.equal(await findOrCreateFolderForChapter('MATH_WORKBOOK_G6', '   '), null);
  assert.equal(await findOrCreateFolderForChapter('', 'Chapter 1'), null);
});

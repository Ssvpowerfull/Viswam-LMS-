const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('../client/node_modules/typescript');

function loadTs(platform, name, dependencies) {
  const filename = path.resolve(__dirname, `../${platform}/src/lib/${name}.ts`);
  const mod = new Module(filename, module);
  mod.require = (id) => {
    const key = id.split('/').pop();
    if (key in dependencies) return dependencies[key];
    throw new Error(`Unexpected runtime dependency: ${id}`);
  };
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
  return mod.exports;
}

const productCode = 'SPELLING_BEE';
const folders = ['1', '2', '3'].flatMap((level, i) => [
  { _id: `level${level}`, name: `Level ${level} (Category-${level})`, productCode, parentFolderId: null },
  { _id: `grades${level}`, name: ['Class 1,2,3', 'Class 4,5&6', 'Class 7,8&9'][i], productCode, parentFolderId: `level${level}` },
  { _id: `schedule${level}`, name: 'Micro Schedule', productCode, parentFolderId: `level${level}` },
]);
const assignmentsFor = (level) => [{ productCode, classLicenses: [{ classNumber: level, subjects: ['Spelling Bee'] }] }];
const scopeFor = (level) => ({ teacherId: 'student', products: [{ productCode, structureType: 'level_based', slots: [{ classNumber: level, subjects: ['Spelling Bee'] }] }] });
const rowFor = (level) => ({ _id: `video${level}`, productCode, classNumber: level, subject: { name: `Spelling Bee_${level}`, classNumber: level, productCode }, pathTopicFolderId: `grades${level}` });
const ids = (rows) => rows.map((r) => r._id).sort();

test('Spelling Bee level folders and videos stay visible across API, web and mobile', async (t) => {
  const backend = await import('../backend/utils/licensedPathScope.js');
  const { studentCanAccessContentRow } = await import('../backend/utils/studentAssignedContent.js');
  const catalog = await import('../backend/utils/productCatalogMatch.js');
  const products = await import('../backend/constants/products.js');
  const browsers = ['client', 'mobile'].map((platform) => {
    const deps = {
      'product-catalog': catalog,
      'product-catalog-match': catalog,
      products,
      'path-folder-id': { normalizePathTopicFolderId: (id) => String(id || '') },
    };
    const licensed = loadTs(platform, 'licensed-class-scope', deps);
    return { platform, licensed, browse: loadTs(platform, 'paths-browse-scope', { ...deps, 'licensed-class-scope': licensed }) };
  });

  for (const level of ['1', '2', '3']) {
    await t.test(`assigned level ${level} includes its grade-group videos only`, () => {
      const assignments = assignmentsFor(level);
      const scope = scopeFor(level);
      const expected = [`level${level}`, `grades${level}`, `schedule${level}`].sort();
      assert.deepEqual(ids(backend.filterPathTopicFoldersForAssignments(folders, assignments, productCode)), expected);
      const rows = ['1', '2', '3'].map(rowFor);
      assert.deepEqual(ids(rows.filter((row) => studentCanAccessContentRow(row, assignments, folders))), [`video${level}`]);
      for (const { platform, licensed, browse } of browsers) {
        assert.deepEqual(ids(licensed.filterPathFoldersToLicensedScope(folders, scope, productCode)), expected, platform);
        const result = browse.scopeFilterProductBrowse(folders, rows, scope, productCode);
        assert.deepEqual(ids(result.folders), expected, platform);
        assert.deepEqual(ids(result.items), [`video${level}`], platform);
        const untagged = { productCode, pathTopicFolderId: `grades${level}` };
        assert.equal(browse.scopeFilterProductBrowse(folders, [untagged], scope, productCode).items.length, 1, platform);
      }
    });
  }

  await t.test('class-based folders still enforce the assigned class and subject', () => {
    const classFolders = [
      { _id: 'class7', name: 'Class 7', productCode },
      { _id: 'maths', name: 'Maths', productCode, parentFolderId: 'class7' },
      { _id: 'science', name: 'Science', productCode, parentFolderId: 'class7' },
      { _id: 'class8', name: 'Class 8', productCode },
    ];
    const assignment = [{ productCode, classLicenses: [{ classNumber: '7', subjects: ['Maths'] }] }];
    assert.deepEqual(ids(backend.filterPathTopicFoldersForAssignments(classFolders, assignment, productCode)), ['class7', 'maths']);
    assert.equal(studentCanAccessContentRow({ productCode, pathTopicFolderId: 'maths' }, assignment, classFolders), true);
    assert.equal(studentCanAccessContentRow({ productCode, pathTopicFolderId: 'science' }, assignment, classFolders), false);
    assert.equal(studentCanAccessContentRow({ productCode, pathTopicFolderId: 'class8' }, assignment, classFolders), false);
    for (const { licensed } of browsers) {
      assert.deepEqual(ids(licensed.filterPathFoldersToLicensedScope(classFolders, scopeFor('7'), productCode)), ['class7', 'maths', 'science']);
    }
  });

  await t.test('unassigned products, inactive content and conflicting levels remain denied', () => {
    assert.equal(studentCanAccessContentRow(rowFor('2'), assignmentsFor('1'), folders), false);
    assert.equal(studentCanAccessContentRow({ ...rowFor('2'), isActive: false }, assignmentsFor('2'), folders), false);
    assert.equal(studentCanAccessContentRow(rowFor('2'), [{ productCode: 'OTHER', classLicenses: assignmentsFor('2')[0].classLicenses }], folders), false);
    assert.equal(studentCanAccessContentRow(rowFor('2'), assignmentsFor('2'), folders.map((f) => f._id === 'grades2' ? { ...f, name: 'Level 3' } : f)), false);
    const academicParent = [{ _id: 'grade8', name: 'Class 8', productCode }, { _id: 'grades2', name: 'Level 2', productCode, parentFolderId: 'grade8' }];
    assert.equal(studentCanAccessContentRow(rowFor('2'), assignmentsFor('2'), academicParent), false, 'a nested level must not override a class-based root');
    assert.deepEqual(backend.filterPathTopicFoldersForAssignments(folders, [], productCode), []);
  });
});

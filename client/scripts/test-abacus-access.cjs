const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
function load(file, mocks) {
  const filename = path.resolve(__dirname, '../src/lib', file);
  const mod = new Module(filename, module);
  mod.require = (name) => name in mocks ? mocks[name] : module.require(name);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
  return mod.exports;
}
const store = new Map();
global.window = { location: { pathname: '/abacus' } };
global.localStorage = { getItem: (key) => store.get(key) || null };
let user = { role: 'admin', productCodes: ['VISWAM'] };
const auth = load('abacus-auth.ts', {
  '@/lib/auth-utils': { getUser: () => user },
  '@/lib/abacus-api': { isAbacusLogin: () => false },
});
const access = load('product-access.ts', {
  '@/lib/auth-utils': { getUser: () => user },
  '@/lib/abacus-auth': auth,
  '@/lib/lms-abacus-routes': { LMS_ABACUS_ROUTES: {} },
});
assert.equal(auth.isAbacusUser(user), false, 'visiting /abacus is not an access grant');
assert.equal(access.getAvailableProducts(user).abacus, false, 'unlicensed school admin has no Abacus access');
user.productCodes = ['ABACUS'];
assert.equal(access.getAvailableProducts(user).abacus, true);
user = { role: 'student', productLine: 'ABACUS', availableProducts: { viswam: true, abacus: false } };
assert.equal(access.hasAbacusAccess(user), false, 'explicit denial wins over legacy productLine');
assert.equal(access.getAvailableProducts(user).abacus, false);
user.availableProducts.abacus = true;
assert.equal(access.hasAbacusAccess(user), true);
console.log('Abacus direct-URL, unlicensed admin, explicit denial and authorized learner checks passed.');

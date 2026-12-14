import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SPACES_PUBLIC_BASE_URL = 'https://bucket.ams3.digitaloceanspaces.com';
process.env.SPACES_KEY = 'AKIDEXAMPLE';
process.env.SPACES_SECRET = 'secret';
process.env.SPACES_REGION = 'ams3';
const { presignGetUrl, signSpacesUrl, unsignSpacesUrl } = await import('../services/cloud-storage.js');

test('SigV4 presign matches the AWS S3 documentation example', () => {
  // docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html (examplebucket/test.txt)
  const url = presignGetUrl({
    url: 'https://examplebucket.s3.amazonaws.com/test.txt',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    region: 'us-east-1',
    now: new Date('2013-05-24T00:00:00Z'),
    expiresIn: 86400,
  });
  assert.equal(new URL(url).searchParams.get('X-Amz-Signature'), 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
});

test('our Spaces addresses are signed, stay the same within the hour and last at least 6 h', () => {
  const plain = 'https://bucket.ams3.digitaloceanspaces.com/content/thumbnails/1-2.jpg';
  const a = signSpacesUrl(plain, new Date('2026-12-14T10:05:00Z'));
  const b = signSpacesUrl(plain, new Date('2026-12-14T10:55:00Z'));
  assert.ok(a.startsWith(`${plain}?`) && a.includes('X-Amz-Signature='));
  assert.equal(a, b, 'identical within one hour, so images cache');
  const q = new URL(a).searchParams;
  const issued = Date.parse(q.get('X-Amz-Date').replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z'));
  assert.ok(issued + Number(q.get('X-Amz-Expires')) * 1000 - Date.parse('2026-12-14T10:55:00Z') >= 6 * 3600 * 1000);
});

test('other links are left alone; a signed link sent back is stored plain', () => {
  const bunny = 'https://vz-1.b-cdn.net/abc/thumbnail.jpg?token=t';
  assert.equal(signSpacesUrl(bunny), bunny);
  assert.equal(signSpacesUrl('/uploads/products/posters/x.jpg'), '/uploads/products/posters/x.jpg');
  assert.equal(signSpacesUrl('https://other.ams3.digitaloceanspaces.com/k.jpg'), 'https://other.ams3.digitaloceanspaces.com/k.jpg');
  const plain = 'https://bucket.ams3.digitaloceanspaces.com/content/a b.pdf';
  const signed = signSpacesUrl(plain);
  assert.ok(signed.includes('/content/a%20b.pdf?'));
  assert.equal(signSpacesUrl(signed), signed, 'never signed twice');
  assert.equal(unsignSpacesUrl(signed), 'https://bucket.ams3.digitaloceanspaces.com/content/a%20b.pdf');
  assert.equal(unsignSpacesUrl(bunny), bunny);
});

test('server hook: replies get signed links, a saved form gets the plain address back', async () => {
  process.env.CLOUD_STORAGE_PROVIDER = 'spaces';
  const { spacesSignedLinks } = await import('../middleware/spacesSignedLinks.js');
  const plain = 'https://bucket.ams3.digitaloceanspaces.com/content/x.pdf';
  const signed = signSpacesUrl(plain);
  const req = { body: { lesson: { fileUrl: signed, files: [signed, 'keep'] }, title: 'T' } };
  let sent = null;
  const headers = {};
  const res = {
    json: () => assert.fail('the hook replaces res.json'),
    get: (k) => headers[k],
    set: (k, v) => { headers[k] = v; },
    send: (text) => { sent = text; },
  };
  spacesSignedLinks(req, res, () => {});
  assert.deepEqual(req.body, { lesson: { fileUrl: plain, files: [plain, 'keep'] }, title: 'T' });
  res.json({ fileUrl: plain, other: '/uploads/a.jpg', n: 1 });
  const out = JSON.parse(sent);
  assert.ok(out.fileUrl.startsWith(`${plain}?`) && out.fileUrl.includes('X-Amz-Signature='));
  assert.equal(out.other, '/uploads/a.jpg');
  assert.equal(out.n, 1);
  assert.match(headers['Content-Type'], /application\/json/);
});

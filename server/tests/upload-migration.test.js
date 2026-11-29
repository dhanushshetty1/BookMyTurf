import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localUploadName, localUploadsIn, rewriteImages } from '../scripts/migrate-uploads-to-s3.js';

test('only plain files under /uploads/ are moved', () => {
  assert.equal(localUploadName('/uploads/abc-1.jpg'), 'abc-1.jpg');
  assert.equal(localUploadName('https://cdn.example/turf-images/abc.jpg'), null, 'already on the CDN');
  assert.equal(localUploadName('/uploads/../.env'), null, 'no path tricks');
  assert.equal(localUploadName('/uploads/.tmp'), null);
  assert.equal(localUploadName(null), null);
});

test('each referenced photo once; rows rewritten only where something moved', () => {
  const rows = [{ images: ['/uploads/a.jpg', 'https://cdn/x.jpg'] }, { images: ['/uploads/a.jpg', '/uploads/b.png'] }];
  assert.deepEqual(localUploadsIn(rows), ['a.jpg', 'b.png']);
  const urls = new Map([['a.jpg', 'https://cdn/turf-images/a.jpg']]);
  assert.deepEqual(rewriteImages(rows[1].images, urls), ['https://cdn/turf-images/a.jpg', '/uploads/b.png'], 'a photo that failed to upload keeps its path');
  assert.equal(rewriteImages(['https://cdn/x.jpg'], urls), null);
});

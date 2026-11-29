import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { MAX_IMAGE_EDGE, persistUploadedImages, uploadDirectory } from '../src/core/middlewares/upload.middleware.js';

const tempDir = path.join(uploadDirectory, '.tmp');

/** A camera-sized JPEG with GPS metadata, written where multer puts uploads. */
const cameraPhoto = async (name) => {
  const file = path.join(tempDir, name);
  await sharp({ create: { width: 4000, height: 3000, channels: 3, background: { r: 30, g: 140, b: 60 } } })
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 58/1 0/1' } })
    .jpeg({ quality: 95 })
    .toFile(file);
  return { path: file, originalname: name, size: fs.statSync(file).size };
};

const run = (files) => new Promise((resolve) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { resolve({ res: this, body }); return this; } };
  persistUploadedImages({ files }, res, (error) => resolve({ res, error }));
});

test('uploads are stored resized, as WebP, without metadata; temp files are removed', async (t) => {
  const prev = process.env.UPLOAD_STORAGE;
  delete process.env.UPLOAD_STORAGE;
  const upload = await cameraPhoto(`test-${Date.now()}.tmp`);
  const originalBytes = upload.size;
  const { error } = await run([upload]);
  t.after(() => {
    if (upload.url) fs.rmSync(path.join(uploadDirectory, path.basename(upload.url)), { force: true });
    if (prev !== undefined) process.env.UPLOAD_STORAGE = prev;
  });
  assert.equal(error, undefined);
  assert.match(upload.url, /^\/uploads\/[0-9a-f-]+\.webp$/);
  const stored = path.join(uploadDirectory, path.basename(upload.url));
  const meta = await sharp(stored).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(Math.max(meta.width, meta.height), MAX_IMAGE_EDGE);
  assert.equal(meta.exif, undefined, 'camera and GPS metadata are dropped');
  assert.ok(fs.statSync(stored).size < originalBytes / 4, 'much smaller than the original');
  assert.equal(fs.existsSync(`${tempDir}/${path.basename(upload.originalname)}`), false, 'the temp upload is gone');
  assert.equal(fs.existsSync(`${tempDir}/${path.basename(upload.originalname)}.webp`), false);
});

test('a file that is not an image is refused', async () => {
  const file = path.join(tempDir, `fake-${Date.now()}.tmp`);
  fs.writeFileSync(file, 'not an image');
  const { res, body } = await run([{ path: file, originalname: 'x.jpg' }]);
  assert.equal(res.statusCode, 400);
  assert.match(body.message, /JPEG, PNG, and WebP/);
  assert.equal(fs.existsSync(file), false);
});

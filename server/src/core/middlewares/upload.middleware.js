import multer from 'multer';
import fs from 'node:fs';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';

export const uploadDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../uploads'
);
const uploadTempDirectory = path.join(uploadDirectory, '.tmp');

fs.mkdirSync(uploadDirectory, { recursive: true });
fs.mkdirSync(uploadTempDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadTempDirectory),
  filename: (_req, _file, cb) => cb(null, `upload-${randomUUID()}.tmp`)
});

// Do not use file.mimetype here: it is supplied by the uploading client.
// Persisted files are validated from their signatures in persistUploadedImages.
export const uploadImages = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 10 }
});

let s3Client;
const getS3Client = () => {
  if (!s3Client) s3Client = new S3Client({ region: process.env.AWS_REGION });
  return s3Client;
};

/** The image type from a file's first bytes (JPEG, PNG or WebP), or null for anything else. */
export const detectImageType = async (filepath) => {
  const handle = await fs.promises.open(filepath, 'r');
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    const bytes = header.subarray(0, bytesRead);
    if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      return { extension: '.png', contentType: 'image/png' };
    }
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { extension: '.jpg', contentType: 'image/jpeg' };
    }
    if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
      return { extension: '.webp', contentType: 'image/webp' };
    }
    return null;
  } finally {
    await handle.close();
  }
};

/** Longest side of a stored photo: sharp on phones and the website, a fraction of a camera original. */
export const MAX_IMAGE_EDGE = 1600;
const WEBP = { extension: '.webp', contentType: 'image/webp' };

/**
 * Re-encodes an uploaded photo for serving: turned upright (from the camera's orientation
 * tag), at most MAX_IMAGE_EDGE on its longest side, as WebP, with its metadata (camera,
 * GPS location) left out. Writes next to the original; returns the new file's path and type.
 */
export const optimizeImage = async (inputPath) => {
  const outputPath = `${inputPath}.webp`;
  await sharp(inputPath)
    .rotate()
    .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(outputPath);
  return { path: outputPath, ...WEBP };
};

const removeTempFiles = async (files = []) => Promise.all(files.flatMap((file) => [file.path, file.optimizedPath].filter(Boolean).map((filePath) =>
  fs.promises.rm(filePath, { force: true }).catch(() => {})
)));

/** The public (CDN) URL of an object in the uploads bucket. */
export const publicS3Url = (key) => `${process.env.S3_PUBLIC_BASE_URL.replace(/\/+$/, '')}/${key
  .split('/')
  .map(encodeURIComponent)
  .join('/')}`;

/**
 * Uploads an image file to the uploads bucket under `key` (cached for a year: keys never get
 * new content). Returns its public URL.
 */
export const putImageFileOnS3 = async (filePath, key, contentType) => {
  await getS3Client().send(new PutObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: key,
    Body: createReadStream(filePath),
    ContentLength: (await fs.promises.stat(filePath)).size,
    ContentType: contentType,
    CacheControl: 'public, max-age=31536000, immutable'
  }));
  return publicS3Url(key);
};

const storeOnS3 = async (filePath, imageType) => {
  const key = `turf-images/${randomUUID()}${imageType.extension}`;
  return { key, url: await putImageFileOnS3(filePath, key, imageType.contentType) };
};

export const persistUploadedImages = async (req, res, next) => {
  const files = req.files || [];
  if (!files.length) return next();

  const detectedTypes = await Promise.all(files.map((file) => detectImageType(file.path).catch(() => null)));
  if (detectedTypes.some((imageType) => !imageType)) {
    await removeTempFiles(files);
    return res.status(400).json({ message: 'Only valid JPEG, PNG, and WebP image files are allowed' });
  }

  // Store a resized WebP copy of each photo, not the camera original.
  const optimized = [];
  try {
    for (const file of files) {
      const result = await optimizeImage(file.path);
      file.optimizedPath = result.path;
      optimized.push(result);
    }
  } catch {
    await removeTempFiles(files);
    return res.status(400).json({ message: 'One of the images could not be read. Try another photo.' });
  }

  if (process.env.UPLOAD_STORAGE === 's3') {
    const uploadedKeys = [];
    try {
      for (let index = 0; index < files.length; index += 1) {
        const stored = await storeOnS3(optimized[index].path, optimized[index]);
        uploadedKeys.push(stored.key);
        files[index].url = stored.url;
      }
      await removeTempFiles(files);
      return next();
    } catch (error) {
      await Promise.all(uploadedKeys.map((Key) => getS3Client().send(new DeleteObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key
      })).catch(() => {})));
      await removeTempFiles(files);
      return next(error);
    }
  }

  try {
    for (let index = 0; index < files.length; index += 1) {
      const filename = `${randomUUID()}${optimized[index].extension}`;
      const destination = path.join(uploadDirectory, filename);
      await fs.promises.rename(optimized[index].path, destination);
      await fs.promises.rm(files[index].path, { force: true }).catch(() => {});
      files[index].optimizedPath = null;
      files[index].filename = filename;
      files[index].path = destination;
      files[index].url = `/uploads/${filename}`;
    }
    return next();
  } catch (error) {
    await removeTempFiles(files);
    return next(error);
  }
};

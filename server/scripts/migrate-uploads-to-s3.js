// Moves photos stored on this server's disk (/uploads/...) to the S3 uploads bucket and points
// the database at their CDN URLs. For switching an existing server to UPLOAD_STORAGE=s3.
// Each photo is resized and re-encoded like new uploads (WebP, at most 1600 px, no metadata).
//
//   node --env-file=.env scripts/migrate-uploads-to-s3.js           # dry run: shows the plan
//   node --env-file=.env scripts/migrate-uploads-to-s3.js --apply   # uploads and updates
//
// Needs AWS_REGION, S3_BUCKET and S3_PUBLIC_BASE_URL (and AWS credentials, e.g. the instance
// role). Safe to run again: photos already on S3 are left alone. Local files are kept; delete
// the uploads folder yourself once the apps show the photos from the CDN.
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const LOCAL_PREFIX = '/uploads/';

/** The file name of a photo stored on this server, or null for anything else (URLs, other paths). */
export const localUploadName = (value) => {
  if (typeof value !== 'string' || !value.startsWith(LOCAL_PREFIX)) return null;
  const name = value.slice(LOCAL_PREFIX.length);
  return /^[A-Za-z0-9._-]+$/.test(name) && !name.startsWith('.') ? name : null;
};

/** Every distinct local photo referenced by the rows' `images`. */
export const localUploadsIn = (rows) => [...new Set(rows.flatMap((row) => row.images.map(localUploadName).filter(Boolean)))];

/** The row's images with moved photos replaced by their new URLs; null when nothing changes. */
export const rewriteImages = (images, urlByName) => {
  let changed = false;
  const next = images.map((value) => {
    const url = urlByName.get(localUploadName(value));
    if (!url) return value;
    changed = true;
    return url;
  });
  return changed ? next : null;
};

const main = async () => {
  const apply = process.argv.includes('--apply');
  for (const name of ['AWS_REGION', 'S3_BUCKET', 'S3_PUBLIC_BASE_URL']) {
    if (!process.env[name]) throw new Error(`${name} must be set`);
  }
  const [{ default: prisma }, { detectImageType, optimizeImage, putImageFileOnS3, uploadDirectory }] = await Promise.all([
    import('../src/core/config/db.js'),
    import('../src/core/middlewares/upload.middleware.js'),
  ]);
  try {
    const tables = { turf: prisma.turf, court: prisma.court };
    const rowsByTable = {};
    for (const [table, model] of Object.entries(tables)) {
      rowsByTable[table] = await model.findMany({ where: { images: { isEmpty: false } }, select: { id: true, images: true } });
    }
    const names = localUploadsIn(Object.values(rowsByTable).flat());
    console.log(`${names.length} photo(s) on this server's disk are referenced by the database.`);

    const urlByName = new Map();
    for (const name of names) {
      const file = path.join(uploadDirectory, name);
      const type = fs.existsSync(file) ? await detectImageType(file).catch(() => null) : null;
      if (!type) { console.warn(`  skip ${name}: missing or not a JPEG/PNG/WebP file`); continue; }
      const key = `turf-images/${path.parse(name).name}.webp`;
      if (!apply) { console.log(`  would upload ${name} -> ${key}`); continue; }
      const optimized = await optimizeImage(file);
      try {
        urlByName.set(name, await putImageFileOnS3(optimized.path, key, optimized.contentType));
      } finally {
        fs.rmSync(optimized.path, { force: true });
      }
      console.log(`  uploaded ${name}`);
    }
    if (!apply) { console.log('Dry run: nothing changed. Run again with --apply to move them.'); return; }

    let updated = 0;
    for (const [table, rows] of Object.entries(rowsByTable)) {
      for (const row of rows) {
        const images = rewriteImages(row.images, urlByName);
        if (!images) continue;
        await tables[table].update({ where: { id: row.id }, data: { images } });
        updated += 1;
      }
    }
    console.log(`Done: ${urlByName.size} photo(s) on S3, ${updated} row(s) updated. Local files were kept.`);
  } finally {
    await prisma.$disconnect();
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.message || error); process.exitCode = 1; });
}

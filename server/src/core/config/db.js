import { PrismaClient } from '@prisma/client';

/**
 * The database URL with this process's connection pool settings. Each server process keeps
 * its own pool, so with several processes (pm2 cluster, more machines) the total is
 * processes × connection_limit, which must stay under the database's max_connections.
 * DB_CONNECTION_LIMIT and DB_POOL_TIMEOUT (seconds) set them, unless the URL already does.
 */
export const withPoolSettings = (url, env = process.env) => {
  if (!url) return url;
  let parsed;
  try { parsed = new URL(url); } catch { return url; }
  const set = (param, value) => {
    const n = Number(value);
    if (value !== undefined && value !== '' && Number.isSafeInteger(n) && n > 0 && !parsed.searchParams.has(param)) parsed.searchParams.set(param, String(n));
  };
  set('connection_limit', env.DB_CONNECTION_LIMIT);
  set('pool_timeout', env.DB_POOL_TIMEOUT);
  return parsed.toString();
};

const url = withPoolSettings(process.env.DATABASE_URL);
const prisma = new PrismaClient(url ? { datasources: { db: { url } } } : undefined);

export default prisma;

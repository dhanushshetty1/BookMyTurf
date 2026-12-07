// Server logs. In production every entry is one JSON line (time, level, msg, and any details) so
// CloudWatch can search and filter them; in development they stay readable text.
//
//   logger.info('Server is running', { port });
//   logger.error('Refund failed', error, { refundId });
//
// Never pass passwords, codes, tokens or full emails/phone numbers.
import { randomUUID } from 'node:crypto';

const json = () => process.env.NODE_ENV === 'production' || process.env.LOG_FORMAT === 'json';

const serializeError = (error) => {
  if (!(error instanceof Error)) return error;
  return {
    name: error.name,
    message: error.message,
    ...(error.code !== undefined ? { code: error.code } : {}),
    ...(error.status !== undefined ? { status: error.status } : {}),
    stack: error.stack,
  };
};

const write = (level, msg, error, details) => {
  // logger.info(msg, details) and logger.error(msg, error, details) both work.
  if (details === undefined && error !== undefined && !(error instanceof Error)) {
    details = error;
    error = undefined;
  }
  const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
  if (json()) {
    const entry = { time: new Date().toISOString(), level, msg, ...(details || {}) };
    if (error !== undefined) entry.err = serializeError(error);
    stream.write(`${JSON.stringify(entry)}\n`);
    return;
  }
  const extra = details && Object.keys(details).length > 0 ? ` ${JSON.stringify(details)}` : '';
  const err = error instanceof Error ? `\n${error.stack || error.message}` : error !== undefined ? ` ${String(error)}` : '';
  stream.write(`${level === 'info' ? '' : `[${level}] `}${msg}${extra}${err}\n`);
};

export const logger = {
  info: (msg, details) => write('info', msg, undefined, details),
  warn: (msg, errorOrDetails, details) => write('warn', msg, errorOrDetails, details),
  error: (msg, errorOrDetails, details) => write('error', msg, errorOrDetails, details),
};

const REQUEST_ID = /^[A-Za-z0-9._-]{8,100}$/;

/**
 * Gives every request an id (kept from the load balancer's X-Request-Id when it sends a sane one),
 * returns it in the X-Request-Id header, and logs one line per finished request in production
 * (method, path without the query string, status, time taken). /health is not logged: the load
 * balancer calls it every few seconds.
 */
export const requestLogger = (req, res, next) => {
  const incoming = req.get('X-Request-Id');
  req.id = incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', req.id);
  if (!json() || req.path === '/health') return next();
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : 'info';
    write(level, 'request', undefined, {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      ms: Math.round(ms),
      ...(req.user?.id ? { userId: req.user.id } : {}),
    });
  });
  return next();
};

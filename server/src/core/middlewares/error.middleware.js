export const errorHandler = (err, req, res, next) => {
  console.error(err.stack);

  let statusCode = Number.isInteger(err.status) && err.status >= 400 && err.status < 600
    ? err.status
    : res.statusCode === 200 ? 500 : res.statusCode;
  let message = statusCode < 500 || (err.exposeMessage && process.env.NODE_ENV !== 'production')
    ? (err.message || 'Request failed')
    : 'Internal Server Error';

  // Handle Prisma Errors
  if (err.name === 'PrismaClientKnownRequestError') {
    if (err.code === 'P2002') {
      statusCode = 409;
      message = 'Duplicate field value entered or Resource already exists';
    } else {
      statusCode = 400;
      message = 'Database request error';
    }
  } else if (err.name === 'PrismaClientValidationError') {
    statusCode = 400;
    message = 'Database validation error';
  } else if (err.name === 'MulterError') {
    statusCode = 400;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'File size is too large. Max limit is 10MB.';
    } else {
      message = `Upload error: ${err.message}`;
    }
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(typeof err.publicCode === 'string' ? { code: err.publicCode } : {}),
    ...(process.env.NODE_ENV !== 'production' ? { stack: err.stack } : {}),
  });
};

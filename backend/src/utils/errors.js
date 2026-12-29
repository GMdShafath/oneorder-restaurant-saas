class AppError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const bad = (m, code, details) => new AppError(400, m, code || 'BAD_REQUEST', details);
const unauthorized = (m = 'Please sign in') => new AppError(401, m, 'UNAUTHORIZED');
const forbidden = (m = 'You do not have permission to do this') => new AppError(403, m, 'FORBIDDEN');
const notFound = (m = 'Not found') => new AppError(404, m, 'NOT_FOUND');
const conflict = (m, code) => new AppError(409, m, code || 'CONFLICT');

module.exports = { AppError, bad, unauthorized, forbidden, notFound, conflict };

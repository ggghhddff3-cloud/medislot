// 404 handler (unknown routes) + global error handler.
// Both return structured JSON { success:false, message } with NO stack trace.

// Unknown route
function notFound(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
}

// Global error handler — registered LAST in server.js
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Mongoose schema validation -> 400 with a list of messages
  if (err && err.name === 'ValidationError') {
    const messages = Object.values(err.errors || {}).map((e) => e.message);
    return res.status(400).json({ success: false, message: 'Validation failed', errors: messages });
  }

  // Duplicate key (e.g. email already registered) -> 409
  if (err && err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({ success: false, message: `${field} already exists.` });
  }

  // Invalid ObjectId in a route param -> 400
  if (err && err.name === 'CastError') {
    return res.status(400).json({ success: false, message: `Invalid ${err.path}: ${err.value}` });
  }

  const status = err && err.status ? err.status : 500;
  return res.status(status).json({ success: false, message: err?.message || 'Internal server error' });
}

module.exports = { notFound, errorHandler };

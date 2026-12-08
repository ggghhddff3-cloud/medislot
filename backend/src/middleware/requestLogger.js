// Global request logger: [METHOD] [PATH] [STATUS] [RESPONSE-TIME ms]
// Uses res.on('finish') so the logged status is the final one.
function requestLogger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    console.log(`[${req.method}] ${req.originalUrl || req.url} ${res.statusCode} ${ms}ms`);
  });
  next();
}

module.exports = requestLogger;

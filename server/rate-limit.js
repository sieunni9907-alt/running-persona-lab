// NOTE: In-memory placeholder limiter. Replace with Redis or gateway limiter in production.
function createRateLimiter({ windowMs, maxRequests }) {
  const buckets = new Map();

  function getClientKey(req) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length > 0) {
      return forwarded.split(",")[0].trim();
    }

    return req.socket.remoteAddress || "unknown";
  }

  return function checkRateLimit(req) {
    const now = Date.now();
    const key = getClientKey(req);
    const bucket = buckets.get(key) || { count: 0, resetAt: now + windowMs };

    if (now > bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = now + windowMs;
    }

    bucket.count += 1;
    buckets.set(key, bucket);

    if (bucket.count > maxRequests) {
      const retryAfterMs = Math.max(bucket.resetAt - now, 0);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    return {
      allowed: true,
      retryAfterSeconds: 0,
    };
  };
}

module.exports = { createRateLimiter };

function shouldAllowOrigin(origin, config) {
  if (config.allowAllOrigins) {
    return "*";
  }

  if (!origin) {
    return "";
  }

  if (config.allowedOrigins.includes(origin)) {
    return origin;
  }

  return "";
}

function applyCors(req, res, config) {
  const origin = req.headers.origin;
  const allowedOrigin = shouldAllowOrigin(origin, config);

  if (!allowedOrigin && origin && !config.allowAllOrigins) {
    return false;
  }

  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  }

  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Session-Id");
  res.setHeader("Access-Control-Max-Age", "86400");

  return true;
}

module.exports = { applyCors };

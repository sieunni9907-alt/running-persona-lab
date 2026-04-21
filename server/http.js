function sendJson(res, statusCode, payload) {
  res.status(statusCode).json(payload);
}

function safeErrorMessage(error) {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Unknown server error";
}

module.exports = { sendJson, safeErrorMessage };

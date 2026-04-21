const path = require("node:path");
const express = require("express");

const { loadConfig } = require("./server/config");
const { applyCors } = require("./server/cors");
const { sendJson, safeErrorMessage } = require("./server/http");
const { PersonaInterviewEngine } = require("./server/persona-engine");
const { createRateLimiter } = require("./server/rate-limit");
const { InMemorySessionStore } = require("./server/session-store");

const { config, validation } = loadConfig();
const app = express();

const sessionStore = new InMemorySessionStore();
const interviewEngine = new PersonaInterviewEngine({
  personasPath: config.personasPath,
  openAiApiKey: config.openAiApiKey,
  model: config.openAiModel,
});

const checkRateLimit = createRateLimiter({
  windowMs: config.rateLimitWindowMs,
  maxRequests: config.rateLimitMaxRequests,
});

app.use((req, res, next) => {
  const allowed = applyCors(req, res, config);
  if (!allowed) {
    return sendJson(res, 403, {
      error: "CORS origin is not allowed",
      code: "CORS_NOT_ALLOWED",
    });
  }

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  return next();
});

app.use(express.json({ limit: "1mb" }));

app.use((error, _req, res, next) => {
  if (error && error.type === "entity.parse.failed") {
    return sendJson(res, 400, {
      error: "Invalid JSON body",
      code: "INVALID_JSON_BODY",
    });
  }
  return next(error);
});

function resolveSessionId(req) {
  const fromQuery = req.query.sessionId;
  const fromHeader = req.headers["x-session-id"];
  const fromBody = req.body && req.body.sessionId;
  const raw = fromQuery || fromHeader || fromBody;
  return sessionStore.normalizeSessionId(typeof raw === "string" ? raw : "");
}

app.get("/api/health", (_req, res) => {
  const connected = validation.errors.length === 0 && validation.hasOpenAiKey;
  return sendJson(res, 200, {
    ok: connected,
    status: connected ? "connected" : "disconnected",
    hasOpenAiKey: validation.hasOpenAiKey,
    errors: validation.errors,
    model: config.openAiModel,
    serverTime: new Date().toISOString(),
  });
});

app.get("/api/session", (req, res) => {
  const sessionId = resolveSessionId(req);
  const turns = sessionStore.readTurns(sessionId);
  return sendJson(res, 200, { sessionId, turns });
});

app.delete("/api/session", (req, res) => {
  const sessionId = resolveSessionId(req);
  sessionStore.clearSession(sessionId);
  return sendJson(res, 200, { ok: true, sessionId });
});

app.post("/api/interview", async (req, res) => {
  const rate = checkRateLimit(req);
  if (!rate.allowed) {
    res.setHeader("Retry-After", String(rate.retryAfterSeconds));
    return sendJson(res, 429, {
      error: `Rate limit exceeded. Try again in ${rate.retryAfterSeconds}s`,
      code: "RATE_LIMIT",
    });
  }

  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  const responseLength = req.body?.responseLength || "medium";
  const filter = req.body?.filter || "all";
  const sessionId = resolveSessionId(req);

  if (!question) {
    return sendJson(res, 400, {
      error: "Question is required",
      code: "INVALID_INPUT",
    });
  }

  if (!["short", "medium", "deep"].includes(responseLength)) {
    return sendJson(res, 400, {
      error: "responseLength must be short | medium | deep",
      code: "INVALID_INPUT",
    });
  }

  if (!validation.hasOpenAiKey) {
    return sendJson(res, 503, {
      error: "OPENAI_API_KEY is missing on server",
      code: "MISSING_OPENAI_KEY",
    });
  }

  try {
    const turns = sessionStore.readTurns(sessionId);

    const turn = await interviewEngine.generateTurn({
      question,
      filter,
      responseLength,
      sessionTurns: turns,
    });

    sessionStore.appendTurn(sessionId, turn);

    return sendJson(res, 200, {
      sessionId,
      turn,
    });
  } catch (error) {
    const message = safeErrorMessage(error);

    if (/rate limit|too many/i.test(message)) {
      return sendJson(res, 429, {
        error: message,
        code: "OPENAI_RATE_LIMIT",
      });
    }

    return sendJson(res, 500, {
      error: message,
      code: "INTERVIEW_FAILED",
    });
  }
});

app.use(express.static(config.staticDir));

app.get("/", (_req, res) => {
  return res.sendFile(path.join(config.staticDir, "run-persona-lab-standalone.html"));
});

app.listen(config.port, config.host, () => {
  // eslint-disable-next-line no-console
  console.log(`[run-persona-lab] server listening on http://${config.host}:${config.port}`);
  if (validation.errors.length > 0) {
    // eslint-disable-next-line no-console
    console.warn("[run-persona-lab] env warnings:", validation.errors.join(" | "));
  }
});

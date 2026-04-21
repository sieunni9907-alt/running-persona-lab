const path = require("node:path");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(process.cwd(), ".env.local") });
dotenv.config({ path: path.join(process.cwd(), ".env") });

function parseAllowedOrigins(value) {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function loadConfig() {
  const nodeEnv = process.env.NODE_ENV || "development";
  const allowAllOrigins = process.env.ALLOW_ALL_ORIGINS
    ? process.env.ALLOW_ALL_ORIGINS === "true"
    : nodeEnv !== "production";

  const config = {
    nodeEnv,
    host: process.env.HOST || "0.0.0.0",
    port: Number(process.env.PORT || "8787"),
    openAiApiKey: process.env.OPENAI_API_KEY || "",
    openAiModel: process.env.RUN_PERSONA_MODEL || "gpt-5.4-mini",
    allowAllOrigins,
    allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
    rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || "60000"),
    rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS || "30"),
    staticDir: path.join(process.cwd(), "public"),
    personasPath: path.join(process.cwd(), "running_personas_detailed.json"),
  };

  const validation = {
    hasOpenAiKey: Boolean(config.openAiApiKey),
    errors: [],
  };

  if (!config.port || Number.isNaN(config.port)) {
    validation.errors.push("PORT must be a valid number");
  }

  if (!config.host || typeof config.host !== "string") {
    validation.errors.push("HOST must be a valid string");
  }

  if (!validation.hasOpenAiKey) {
    validation.errors.push("OPENAI_API_KEY is missing");
  }

  if (!config.rateLimitWindowMs || Number.isNaN(config.rateLimitWindowMs) || config.rateLimitWindowMs < 1000) {
    validation.errors.push("RATE_LIMIT_WINDOW_MS must be a number >= 1000");
  }

  if (!config.rateLimitMaxRequests || Number.isNaN(config.rateLimitMaxRequests) || config.rateLimitMaxRequests < 1) {
    validation.errors.push("RATE_LIMIT_MAX_REQUESTS must be a number >= 1");
  }

  return { config, validation };
}

module.exports = { loadConfig };

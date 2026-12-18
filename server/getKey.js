const fs = require("node:fs");
const path = require("node:path");

// Load the project's .env without adding a package such as dotenv.
function loadEnvFile() {
  const envPath = path.join(__dirname, "..", ".env");

  if (!fs.existsSync(envPath)) return {};

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  const fileValues = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf("=");
    if (separator === -1) continue;

    const name = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    value = value.replace(/^(["'])(.*)\1$/, "$2");

    if (name) fileValues[name] = value;
    if (name && process.env[name] === undefined) {
      process.env[name] = value;
    }
  }

  return fileValues;
}

class KeygenError extends Error {
  constructor(message, fix) {
    super(message);
    this.name = "KeygenError";
    this.fix = fix;
  }
}

let cachedApiKey = null;
let cachedExpiresAt = 0;
let requestInFlight = null;
const KEYGEN_REQUEST_TIMEOUT_MS = 4000;

function loadKeygenConfig() {
  const fileValues = loadEnvFile();
  return {
    baseUrl: String(process.env.KEYGEN_URL || fileValues.KEYGEN_URL || "").replace(/\/+$/, ""),
    token: process.env.KEYGEN_TOKEN || fileValues.KEYGEN_TOKEN,
  };
}

function hasKeygenConfig() {
  const { baseUrl, token } = loadKeygenConfig();
  return Boolean(
    baseUrl &&
      baseUrl !== "paste-here" &&
      token &&
      token !== "paste-here"
  );
}

function clearCachedKey() {
  cachedApiKey = null;
  cachedExpiresAt = 0;
}

function parseExpiresAt(value) {
  if (typeof value === "number" || (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()))) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return NaN;
    return numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
  }
  return Date.parse(value || "");
}

function makeKeygenError(message, fix) {
  console.error(`[getKey] ${fix}`);
  return new KeygenError(message, fix);
}

async function readJsonResponse(response) {
  const raw = await response.text();
  if (!raw.trim()) {
    throw makeKeygenError(
      `MindDo returned an empty response (HTTP ${response.status}).`,
      "Check KEYGEN_URL and make sure /api/lookup-key returns JSON with apiKey and expiresAt."
    );
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw makeKeygenError(
      `MindDo returned a non-JSON response (HTTP ${response.status}).`,
      "Check KEYGEN_URL: it must be the MindDo API base URL, and /api/lookup-key must return JSON with apiKey and expiresAt. Do not include /api/lookup-key in KEYGEN_URL."
    );
  }
}

async function requestNewKey() {
  const { baseUrl, token } = loadKeygenConfig();

  if (!baseUrl || baseUrl === "paste-here" || !token || token === "paste-here") {
    throw makeKeygenError(
      "The AI connection is not configured yet.",
      "Fill in KEYGEN_URL and KEYGEN_TOKEN in .env."
    );
  }

  let response;
  let body;

  try {
    response = await fetch(`${baseUrl}/api/lookup-key`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: "{}",
      signal: AbortSignal.timeout(KEYGEN_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw makeKeygenError(
      "The AI connection could not be reached.",
      error instanceof Error ? error.message : "Check the MindDo service and try again."
    );
  }

  body = await readJsonResponse(response);

  if (!response.ok || body?.error) {
    const errorBody = typeof body?.error === "string" ? { message: body.error } : body?.error;
    throw makeKeygenError(
      errorBody?.message || `MindDo returned HTTP ${response.status}.`,
      errorBody?.fix || "Check the MindDo settings and try again."
    );
  }

  const expiresAt = parseExpiresAt(body?.expiresAt);

  if (typeof body?.apiKey !== "string" || !body.apiKey.trim() || !Number.isFinite(expiresAt)) {
    throw makeKeygenError(
      "MindDo returned an incomplete AI key response.",
      "Make sure the response includes apiKey and expiresAt."
    );
  }

  cachedApiKey = body.apiKey;
  cachedExpiresAt = expiresAt;
  return cachedApiKey;
}

/**
 * Get the server-side AI key. It is cached until expiresAt.
 * Pass { forceRefresh: true } after OpenAI rejects the cached key.
 * The thrown error's message is safe to show to the user; log its fix server-side.
 */
async function getKey({ forceRefresh = false } = {}) {
  loadEnvFile();

  if (!forceRefresh && cachedApiKey && cachedExpiresAt > Date.now()) {
    return cachedApiKey;
  }

  if (!requestInFlight) {
    if (forceRefresh) clearCachedKey();
    requestInFlight = requestNewKey().finally(() => {
      requestInFlight = null;
    });
  }

  return requestInFlight;
}

module.exports = {
  getKey,
  KeygenError,
  clearCachedKey,
  hasKeygenConfig,
};

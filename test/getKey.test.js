const test = require("node:test");
const assert = require("node:assert/strict");
const { clearCachedKey, getKey } = require("../server/getKey");

const originalFetch = global.fetch;
const originalKeygenUrl = process.env.KEYGEN_URL;
const originalKeygenToken = process.env.KEYGEN_TOKEN;

function useTestConfig() {
  process.env.KEYGEN_URL = "https://minddo.test";
  process.env.KEYGEN_TOKEN = "test-token";
  clearCachedKey();
}

test.after(() => {
  global.fetch = originalFetch;
  if (originalKeygenUrl === undefined) delete process.env.KEYGEN_URL;
  else process.env.KEYGEN_URL = originalKeygenUrl;
  if (originalKeygenToken === undefined) delete process.env.KEYGEN_TOKEN;
  else process.env.KEYGEN_TOKEN = originalKeygenToken;
  clearCachedKey();
});

test("a non-JSON key service response shows a useful error and tries once", async () => {
  useTestConfig();
  let calls = 0;
  const logs = [];
  const originalConsoleError = console.error;
  console.error = (message) => logs.push(String(message));
  global.fetch = async () => {
    calls += 1;
    return new Response("The page you requested is not valid JSON.", { status: 502, headers: { "content-type": "text/plain" } });
  };

  try {
    await assert.rejects(getKey(), (error) => {
      assert.equal(error.message, "MindDo returned a non-JSON response (HTTP 502).");
      assert.match(error.fix, /KEYGEN_URL/);
      return true;
    });
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(calls, 1);
  assert.match(logs.join("\n"), /KEYGEN_URL/);
});

test("a valid key is cached until it expires", async () => {
  useTestConfig();
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ apiKey: "server-key", expiresAt: new Date(Date.now() + 60_000).toISOString() }), { status: 200, headers: { "content-type": "application/json" } });
  };

  assert.equal(await getKey(), "server-key");
  assert.equal(await getKey(), "server-key");
  assert.equal(calls, 1);
});

test("a Unix-second expiry is normalized and cached", async () => {
  useTestConfig();
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ apiKey: "server-key", expiresAt: Math.floor(Date.now() / 1000) + 60 }), { status: 200, headers: { "content-type": "application/json" } });
  };

  assert.equal(await getKey(), "server-key");
  assert.equal(await getKey(), "server-key");
  assert.equal(calls, 1);
});

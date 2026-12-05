const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");
const { applyAction, cloneStateForViewer, createInitialState, getRules } = require("./gameEngine");
const { makeBroadcast } = require("./broadcaster");

const publicDir = path.resolve(__dirname, "..", "public");
let gameState = createInitialState();
let nextBroadcastId = 2;
const MIME_TYPES = { ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8" };

function sendJson(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data));
}

function addBroadcast(broadcast) {
  gameState.broadcasts.push({ ...broadcast, id: nextBroadcastId++, at: new Date().toISOString() });
  gameState.broadcasts = gameState.broadcasts.slice(-30);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 100_000) reject(new Error("Request is too large."));
    });
    request.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(new Error("Request body must be valid JSON.")); }
    });
    request.on("error", reject);
  });
}

function serveFile(response, pathname) {
  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(publicDir, relativePath);
  if (!filePath.startsWith(publicDir)) return sendJson(response, 403, { error: "Not allowed." });
  fs.readFile(filePath, (error, data) => {
    if (error) return sendJson(response, 404, { error: "Page not found." });
    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, { "Content-Type": MIME_TYPES[extension] || "application/octet-stream" });
    response.end(data);
  });
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, "http://localhost");
  try {
    if (request.method === "GET" && requestUrl.pathname === "/api/health") return sendJson(response, 200, { ok: true });
    if (request.method === "GET" && requestUrl.pathname === "/api/rules") return sendJson(response, 200, getRules());
    if (request.method === "GET" && requestUrl.pathname === "/api/game") {
      return sendJson(response, 200, cloneStateForViewer(gameState, requestUrl.searchParams.get("viewerId")));
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/game/reset") {
      gameState = createInitialState();
      nextBroadcastId = 2;
      return sendJson(response, 200, { state: cloneStateForViewer(gameState, requestUrl.searchParams.get("viewerId")) });
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/game/action") {
      const action = await readBody(request);
      const event = applyAction(gameState, action);
      const broadcast = await makeBroadcast({ event, state: gameState, viewerId: action.viewerId || action.actorId });
      addBroadcast(broadcast);
      return sendJson(response, 200, { state: cloneStateForViewer(gameState, action.viewerId || action.actorId), broadcast });
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/ai/command") {
      const body = await readBody(request);
      const broadcast = await makeBroadcast({ command: body.command, state: gameState, viewerId: body.viewerId });
      addBroadcast(broadcast);
      return sendJson(response, 200, { state: cloneStateForViewer(gameState, body.viewerId), broadcast });
    }
    if (request.method === "GET") return serveFile(response, requestUrl.pathname);
    return sendJson(response, 405, { error: "Method not allowed." });
  } catch (error) {
    return sendJson(response, 400, { error: error.message });
  }
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => console.log(`Learn to Play is running at http://localhost:${port}`));

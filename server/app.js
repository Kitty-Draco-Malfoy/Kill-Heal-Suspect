const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");
const { advanceNpcBehavior, applyAction, cloneState, cloneStateForViewer, createInitialState, getRules } = require("./gameEngine");
const { makeBroadcast } = require("./broadcaster");

const publicDir = path.resolve(__dirname, "..", "public");
let gameState = createInitialState();
let nextBroadcastId = 2;
const developerViewers = new Set();
const humanViewers = new Set(["nova"]);
let gameStarted = false;
const npcTimer = setInterval(() => { if (gameStarted) advanceNpcBehavior(gameState, humanViewers, 0.25); }, 250);
npcTimer.unref?.();
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data));
}

function addBroadcast(broadcast) {
  gameState.broadcasts.push({ ...broadcast, id: nextBroadcastId++, at: new Date().toISOString() });
  gameState.broadcasts = gameState.broadcasts.slice(-30);
}

function stateForViewer(viewerId) {
  return developerViewers.has(viewerId) ? cloneState(gameState) : cloneStateForViewer(gameState, viewerId);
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
  const relativeToPublic = path.relative(publicDir, filePath);
  if (relativeToPublic.startsWith("..") || path.isAbsolute(relativeToPublic)) {
    return sendJson(response, 403, { error: "Not allowed." });
  }
  fs.readFile(filePath, (error, data) => {
    if (error) return sendJson(response, 404, { error: "Page not found." });
    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, { "Content-Type": MIME_TYPES[extension] || "application/octet-stream" });
    response.end(data);
  });
}

async function handleRequest(request, response) {
  const requestUrl = new URL(request.url, "http://localhost");
  try {
    if (request.method === "GET" && requestUrl.pathname === "/api/health") return sendJson(response, 200, { ok: true });
    if (request.method === "GET" && requestUrl.pathname === "/api/rules") return sendJson(response, 200, getRules());
    if (request.method === "GET" && requestUrl.pathname === "/api/game") {
      const viewerId = requestUrl.searchParams.get("viewerId");
      if (viewerId) humanViewers.add(viewerId);
      return sendJson(response, 200, { state: stateForViewer(viewerId), developer: developerViewers.has(viewerId), lobby: !gameStarted });
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/game/start") {
      const viewerId = requestUrl.searchParams.get("viewerId") || "nova";
      humanViewers.add(viewerId); gameStarted = true;
      return sendJson(response, 200, { state: stateForViewer(viewerId), developer: developerViewers.has(viewerId), lobby: false });
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/game/reset") {
      gameState = createInitialState();
      nextBroadcastId = 2;
      developerViewers.clear();
      humanViewers.clear(); humanViewers.add(requestUrl.searchParams.get("viewerId") || "nova");
      gameStarted = false;
      return sendJson(response, 200, { state: cloneStateForViewer(gameState, requestUrl.searchParams.get("viewerId")), developer: false, lobby: true });
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/game/action") {
      if (!gameStarted) return sendJson(response, 409, { error: "The ship is still in the lobby. Start the game first." });
      const action = await readBody(request);
      const event = applyAction(gameState, action);
      const viewerId = action.viewerId || action.actorId || null;
      if (viewerId) humanViewers.add(viewerId);
      advanceNpcBehavior(gameState, humanViewers, 0.08);
      const broadcast = event.type === "move" ? null : await makeBroadcast({ event, state: gameState, viewerId: action.viewerId || action.actorId });
      if (broadcast) addBroadcast(broadcast);
      return sendJson(response, 200, { state: stateForViewer(viewerId), broadcast, developer: developerViewers.has(viewerId) });
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/ai/command") {
      const body = await readBody(request);
      const command = String(body.command || "").trim().toLowerCase();
      if (command === "secret") {
        if (body.viewerId) developerViewers.add(body.viewerId);
        const broadcast = { source: "Developer console", message: "Developer model unlocked. The full 2D player map is now visible." };
        addBroadcast(broadcast);
        return sendJson(response, 200, { state: cloneState(gameState), broadcast, developer: true });
      }
      const broadcast = await makeBroadcast({ command: body.command, state: gameState, viewerId: body.viewerId });
      addBroadcast(broadcast);
      return sendJson(response, 200, { state: stateForViewer(body.viewerId), broadcast, developer: developerViewers.has(body.viewerId) });
    }
    if (request.method === "GET") {
      if (requestUrl.pathname === "/favicon.ico") return serveFile(response, "/favicon.svg");
      return serveFile(response, requestUrl.pathname);
    }
    return sendJson(response, 405, { error: "Method not allowed." });
  } catch (error) {
    return sendJson(response, 400, { error: error.message });
  }
}

module.exports = { handleRequest };

const { clearCachedKey, getKey, hasKeygenConfig } = require("./getKey");
const { getRules, getTaskSummary } = require("./gameEngine");
const BROADCAST_TIMEOUT_MS = 8000;
const AI_EVENT_TYPES = new Set(["sabotage", "repair", "eliminate", "eject", "revive", "meeting", "vote-result", "win"]);
const LOCAL_COMMANDS = new Set(["rules", "tasks", "events", "win"]);

function shouldUseAI({ event = null, command = "" } = {}) {
  const normalizedCommand = String(command || "").trim().toLowerCase();
  if (normalizedCommand) return !LOCAL_COMMANDS.has(normalizedCommand);
  return AI_EVENT_TYPES.has(event?.type);
}

function hideLocationNames(message) {
  const roomPattern = getRules().rooms.map((room) => room.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return String(message || "").replace(new RegExp(`\\b(?:${roomPattern})\\b`, "gi"), "somewhere on the ship");
}

function localBroadcast(event, state) {
  if (!event) return "Ship AI online. Ask for rules or tasks whenever you need a reminder.";
  switch (event.type) {
    case "start": return "Ship AI online. Finish tasks, watch the event feed, and remember that ghosts can still send pings.";
    case "task": return `${event.text} Keep noticing who is helping the ship and who is only pretending.`;
    case "move": return "A crew member moved somewhere on the ship. Keep your eyes open in your area.";
    case "vent-enter": return "Someone used the vent network. A vent can be a clue, but it does not prove a role by itself.";
    case "vent-travel": return "Someone traveled through the vent network. Watch for who appears nearby.";
    case "vent-exit": return "Someone came out of the vent network. Compare what you saw with the meeting clues.";
    case "sabotage": return "A ship problem is active. Find the Reactor and repair it before trusting anyone's story.";
    case "repair": return `${event.text} Working together keeps the ship safe.`;
    case "eliminate": return `${event.text} The crew should compare clues before trusting the next story.`;
    case "eject":
    case "eject-miss": return `${event.text} Police choices can change the whole round.`;
    case "revive": return `${event.text} The healer has one powerful second chance.`;
    case "vent": return `${event.text} A vent is useful for movement, but it also creates a clue.`;
    case "ghost": return `${event.text} Ghosts cannot do normal actions, but they can still speak up.`;
    case "win": return event.text;
    default: return event.text;
  }
}

function commandBroadcast(command, state, viewerId) {
  const normalized = String(command || "").trim().toLowerCase();
  const rules = getRules();
  if (normalized === "rules") {
    return `${rules.goal}\n\n${rules.roles.map((role) => `${role.label}: ${role.rule}`).join("\n")}\n\n${rules.win.join(" ")}\n\n${rules.sabotage}`;
  }
  if (normalized === "tasks") {
    const players = viewerId ? state.players.filter((player) => player.id === viewerId) : state.players;
    return players.map((player) => {
      const tasks = player.tasks.map((task) => `${player.completedTaskIds.includes(task.id) ? "✓" : "○"} ${task.name} (${task.room})`).join(", ");
      return `${player.name}: ${tasks}`;
    }).join("\n");
  }
  if (normalized === "events") return state.events.slice(0, 5).map((event) => ["move", "vent-enter", "vent-travel", "vent-exit"].includes(event.type) && event.actorId !== viewerId ? "A crew member moved somewhere out of sight." : event.text).join("\n");
  if (normalized === "win") {
    if (state.winner === "innocents") return "The innocents have won this round.";
    if (state.winner === "killers") return "The killers have won this round.";
    return "The round is still going. Finish tasks, find clues, and be kind while you investigate.";
  }
  return "Try one of the ship commands: rules, tasks, events, or win.";
}

function buildPrompt({ event, command, state, viewerId }) {
  return [
    "You are the friendly broadcaster for Learn to Play, a kid-safe social deduction game.",
    "Explain rules and ship events in one or two short, encouraging sentences.",
    "Teach noticing, fair play, teamwork, and playful trickiness. Never reveal hidden strategy beyond the supplied state.",
    `The current viewer is ${viewerId || "unknown"}. Never reveal an exact location, room, or vent movement for another player. Say they moved out of sight unless the supplied event is about the current viewer.`,
    command ? `Command requested: ${command}` : `Latest event: ${event?.text || "none"}`,
    `Rules: ${JSON.stringify(getRules())}`,
    `Task progress: ${JSON.stringify(getTaskSummary(state))}`,
    `Recent events: ${JSON.stringify(state.events.slice(0, 8))}`,
  ].join("\n");
}

function extractResponseText(body) {
  if (typeof body?.output_text === "string" && body.output_text.trim()) return body.output_text.trim();
  const parts = body?.output?.flatMap((item) => item.content || []) || [];
  return parts.map((part) => part.text || "").join(" ").trim();
}

async function readOpenAIResponse(response) {
  const raw = await response.text();
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`OpenAI returned a non-JSON response (HTTP ${response.status}).`);
  }
}

async function askOpenAI(prompt, signal) {
  let apiKey = await getKey();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4o-mini", input: prompt }),
      signal,
    });
    const body = await readOpenAIResponse(response);
    if ((response.status === 401 || response.status === 403) && attempt === 0) {
      clearCachedKey();
      apiKey = await getKey({ forceRefresh: true });
      continue;
    }
    if (!response.ok) throw new Error(body?.error?.message || `OpenAI returned HTTP ${response.status}.`);
    const text = extractResponseText(body);
    if (!text) throw new Error("The AI returned an empty broadcast.");
    return text;
  }
  throw new Error("The AI key was rejected twice.");
}

async function makeBroadcast({ event = null, command = "", state, viewerId = null }) {
  const fallback = command ? commandBroadcast(command, state, viewerId) : localBroadcast(event, state);
  if (!shouldUseAI({ event, command }) || !hasKeygenConfig()) return { source: "Ship AI (local)", message: fallback };
  const controller = new AbortController();
  try {
    let timer;
    const message = await Promise.race([
      askOpenAI(buildPrompt({ event, command, state, viewerId }), controller.signal),
      new Promise((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error("AI broadcaster timed out; using the local broadcaster.")); }, BROADCAST_TIMEOUT_MS);
      }),
    ]).finally(() => clearTimeout(timer));
    return { source: "MindDo AI", message: hideLocationNames(message) };
  } catch (error) {
    console.error(`[broadcaster] ${error.message}`);
    return { source: "Ship AI (local fallback)", message: fallback, errorMessage: error.message };
  }
}

module.exports = { makeBroadcast, localBroadcast, commandBroadcast, shouldUseAI };

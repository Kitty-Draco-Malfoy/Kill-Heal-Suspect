const ROLES = Object.freeze({
  police: { label: "Police", color: "#ff5f6d", rule: "Eject one suspect. If they are innocent, you leave with them." },
  healer: { label: "Healer", color: "#39d9c0", rule: "Bring one ghost back to life once each round." },
  engineer: { label: "Engineer", color: "#4ba3ff", rule: "Use the vent network to move between rooms." },
  innocent: { label: "Innocent", color: "#ffd166", rule: "Finish every task. All innocents completing tasks wins the round." },
  killer: { label: "Killer", color: "#d77bff", rule: "Eliminate players, trigger ship problems, and outnumber the rest." },
});

const ROOMS = Object.freeze(["Bridge", "Medbay", "Cafeteria", "Reactor", "Engine Room", "Corridors"]);
const LOCAL_VIEW_RADIUS = 24;
const VENTS = Object.freeze([
  { id: "bridge", label: "Bridge Vent", room: "Bridge", x: 20, y: 20 },
  { id: "medbay", label: "Medbay Vent", room: "Medbay", x: 80, y: 20 },
  { id: "reactor", label: "Reactor Vent", room: "Reactor", x: 20, y: 80 },
  { id: "engine", label: "Engine Vent", room: "Engine Room", x: 80, y: 80 },
  { id: "cafeteria", label: "Cafeteria Vent", room: "Cafeteria", x: 50, y: 50 },
]);

const PLAYER_BLUEPRINTS = [
  ["riley", "Riley", "police", "Bridge", 17, 18, "#e53935"], ["maya", "Maya", "healer", "Medbay", 82, 18, "#26c6da"],
  ["quinn", "Quinn", "engineer", "Engine Room", 82, 82, "#42a5f5"], ["jax", "Jax", "killer", "Reactor", 18, 82, "#8e24aa"],
  ["skye", "Skye", "killer", "Corridors", 50, 27, "#212121"], ["nova", "Nova", "innocent", "Cafeteria", 46, 47, "#7cb342"],
  ["ash", "Ash", "innocent", "Bridge", 25, 24, "#43a047"], ["blair", "Blair", "innocent", "Bridge", 28, 15, "#fdd835"],
  ["casey", "Casey", "innocent", "Medbay", 74, 23, "#fb8c00"], ["drew", "Drew", "innocent", "Medbay", 86, 28, "#f4511e"],
  ["eli", "Eli", "innocent", "Cafeteria", 56, 43, "#8d6e63"], ["fin", "Fin", "innocent", "Cafeteria", 43, 55, "#00acc1"],
  ["gray", "Gray", "innocent", "Cafeteria", 56, 54, "#90a4ae"], ["harper", "Harper", "innocent", "Reactor", 25, 74, "#3949ab"],
  ["ivy", "Ivy", "innocent", "Reactor", 14, 88, "#d81b60"], ["jordan", "Jordan", "innocent", "Engine Room", 74, 75, "#6d4c41"],
  ["kai", "Kai", "innocent", "Engine Room", 87, 88, "#00bfa5"], ["lennon", "Lennon", "innocent", "Corridors", 38, 30, "#7e57c2"],
  ["morgan", "Morgan", "innocent", "Corridors", 63, 70, "#c0ca33"], ["parker", "Parker", "innocent", "Corridors", 67, 36, "#1e88e5"],
];

const TASK_LIBRARY = [
  { id: "wires", name: "Connect the wires", room: "Corridors", kind: "wires", steps: 5, interaction: "Connect the next matching wire" },
  { id: "garbage", name: "Empty the garbage disposal", room: "Cafeteria", kind: "garbage", steps: 5, interaction: "Pull the disposal lever" },
  { id: "keycard", name: "Swipe the key card", room: "Bridge", kind: "keycard", steps: 4, interaction: "Swipe the card through the reader" },
  { id: "asteroids", name: "Clear the asteroids", room: "Bridge", kind: "asteroids", steps: 7, interaction: "Target the next asteroid" },
  { id: "fuel", name: "Fill the fuel levels", room: "Engine Room", kind: "fuel", steps: 6, interaction: "Pump fuel into the next tank" },
  { id: "reactor-memory", name: "Repeat the reactor memory", room: "Reactor", kind: "memory", steps: 6, interaction: "Press the next reactor symbol" },
  { id: "download", name: "Download the ship data", room: "Medbay", kind: "download", steps: 8, interaction: "Transfer the next data packet" },
  { id: "medscan", name: "Calibrate the med scanner", room: "Medbay", kind: "scanner", steps: 5, interaction: "Match the scanner signal" },
  { id: "engine", name: "Tune the engine", room: "Engine Room", kind: "engine", steps: 6, interaction: "Set the next engine dial" },
  { id: "oxygen", name: "Balance the oxygen", room: "Reactor", kind: "oxygen", steps: 5, interaction: "Balance the oxygen valve" },
  { id: "starmap", name: "Upload the star map", room: "Corridors", kind: "download", steps: 7, interaction: "Transfer the next map packet" },
  { id: "logs", name: "Log the ship report", room: "Bridge", kind: "keycard", steps: 4, interaction: "Stamp the next report page" },
].map((task) => Object.freeze(task));

const TASKS = PLAYER_BLUEPRINTS.map((_, playerIndex) => [0, 1, 2].map((offset) => ({
  ...TASK_LIBRARY[(playerIndex + offset * 3) % TASK_LIBRARY.length],
})));

let nextEventId = 1;
function makeEvent(text, type, actorId = null, targetId = null) { return { id: nextEventId++, type, text, actorId, targetId, at: new Date().toISOString() }; }

function createInitialState() {
  nextEventId = 1;
  const players = PLAYER_BLUEPRINTS.map(([id, name, role, room, x, y, color], index) => ({
    id, name, role, room, x, y, color, tasks: TASKS[index], completedTaskIds: [], activeTaskId: null, taskProgress: 0, alive: true, ghost: false, inVent: false, ventId: null, vx: 0, vy: 0, heading: 0,
  }));
  return {
    round: 1, status: "playing", winner: null, healerUsed: false, sabotage: null, meeting: null, lastMeeting: null, reportedBodyIds: [], npcTick: 0, players,
    events: [makeEvent("The Starling is ready. Move through the ship, complete tasks, and watch what people do.", "start")],
    broadcasts: [{ id: 1, source: "Ship AI", message: "Welcome aboard. Check your tasks, explore your area, and trust clues—not guesses.", at: new Date().toISOString() }],
  };
}

function cloneState(state) { return JSON.parse(JSON.stringify(state)); }
function distanceBetween(a, b) { return Math.hypot(Number(a.x) - Number(b.x), Number(a.y) - Number(b.y)); }
function cloneStateForViewer(state, viewerId) {
  const visible = cloneState(state); const viewer = state.players.find((player) => player.id === viewerId);
  visible.players = visible.players.map((player) => {
    if (player.id === viewerId) return player;
    const nearby = Boolean(viewer && !player.inVent && Number.isFinite(player.x) && distanceBetween(player, viewer) <= LOCAL_VIEW_RADIUS);
    return nearby ? { ...player, role: null, nearby: true } : { ...player, role: null, room: null, x: null, y: null, inVent: false, ventId: null, nearby: false };
  });
  visible.events = visible.events.map((item) => {
    if (item.actorId === viewerId || !["move", "vent-enter", "vent-travel", "vent-exit"].includes(item.type)) return item;
    const actor = state.players.find((player) => player.id === item.actorId);
    return viewer && actor && distanceBetween(actor, viewer) <= LOCAL_VIEW_RADIUS ? item : { ...item, text: `${actor?.name || "Someone"} moved somewhere out of sight.` };
  });
  return visible;
}

function findPlayer(state, id) { const player = state.players.find((candidate) => candidate.id === id); if (!player) throw new Error("That player is not on the ship."); return player; }
function assertPlaying(state) { if (state.status !== "playing") throw new Error("The round is over. Reset the ship to play again."); }
function assertFree(state) { assertPlaying(state); if (state.meeting) throw new Error("A meeting is active. Cast a vote first."); }
function assertLiving(player) { if (!player.alive || player.ghost) throw new Error(`${player.name} is a ghost and cannot do that.`); }
function addEvent(state, text, type, actorId = null, targetId = null) { const item = makeEvent(text, type, actorId, targetId); state.events.unshift(item); state.events = state.events.slice(0, 40); return item; }
function livingPlayers(state) { return state.players.filter((player) => player.alive && !player.ghost); }
function taskIsComplete(player) { return player.completedTaskIds.length >= player.tasks.length; }
function clamp(value, minimum, maximum) { return Math.max(minimum, Math.min(maximum, value)); }
function currentTask(player) { return player.tasks[player.completedTaskIds.length] || null; }
function roomForPosition(x, y) {
  if (x < 34 && y < 34) return "Bridge";
  if (x > 66 && y < 34) return "Medbay";
  if (x > 34 && x < 66 && y > 34 && y < 66) return "Cafeteria";
  if (x < 34 && y > 66) return "Reactor";
  if (x > 66 && y > 66) return "Engine Room";
  return "Corridors";
}

function evaluateWinner(state) {
  const killers = livingPlayers(state).filter((player) => player.role === "killer");
  const nonKillers = livingPlayers(state).filter((player) => player.role !== "killer");
  const innocents = state.players.filter((player) => player.role === "innocent");
  if (killers.length === 0 || innocents.every(taskIsComplete)) state.winner = "innocents";
  else if (killers.length >= nonKillers.length) state.winner = "killers";
  if (state.winner && state.status !== "won") { state.status = "won"; addEvent(state, state.winner === "innocents" ? "The crew wins! Every innocent completed every task." : "The killers win! They now match or outnumber the rest of the crew.", "win"); }
  return state.winner;
}

function startTask(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor); if (actor.inVent) throw new Error("Come out of the vent before working on a task.");
  const task = currentTask(actor); if (!task) throw new Error(`${actor.name} has finished every task.`);
  if (actor.room !== task.room) throw new Error(`Go to ${task.room} to do “${task.name}”.`);
  if (actor.activeTaskId) throw new Error(`${actor.name} is already working on “${task.name}”.`);
  actor.activeTaskId = task.id; actor.taskProgress = 0;
  return addEvent(state, `${actor.name} started “${task.name}”.`, "task-start", actor.id);
}

function interactTask(state, actorId, action = {}) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor); const task = currentTask(actor);
  if (!task) throw new Error(`${actor.name} has finished every task.`);
  if (actor.room !== task.room) throw new Error(`Go to ${task.room} to do “${task.name}”.`);
  if (actor.activeTaskId !== task.id) throw new Error(`Interact with the ${task.name} station to begin.`);
  if (action.interaction && action.interaction !== task.kind) throw new Error(`Use the ${task.interaction.toLowerCase()}.`);
  actor.taskProgress = Math.min(task.steps, Number(actor.taskProgress || 0) + 1);
  if (actor.taskProgress < task.steps) return addEvent(state, `${actor.name} worked on “${task.name}” (${actor.taskProgress}/${task.steps}).`, "task-progress", actor.id);
  actor.completedTaskIds.push(task.id); actor.activeTaskId = null; actor.taskProgress = 0;
  const item = addEvent(state, `${actor.name} finished “${task.name}”.`, "task", actor.id); evaluateWinner(state); return item;
}

function completeTask(state, actorId) {
  const actor = findPlayer(state, actorId);
  if (!actor.activeTaskId) startTask(state, actorId);
  return interactTask(state, actorId, {});
}

const ROOM_CENTERS = Object.freeze({ Bridge: [20, 20], Medbay: [80, 20], Cafeteria: [50, 50], Reactor: [20, 80], "Engine Room": [80, 80], Corridors: [50, 28] });

const PLAYER_RADIUS = 1.25;
const PLAYER_MAX_SPEED = 16;
const PLAYER_ACCELERATION = 52;
const PLAYER_FRICTION = 18;
const WALKABLE_AREAS = Object.freeze([
  { minX: 6, maxX: 34, minY: 6, maxY: 34 }, { minX: 66, maxX: 94, minY: 6, maxY: 34 },
  { minX: 38, maxX: 62, minY: 38, maxY: 62 }, { minX: 6, maxX: 34, minY: 66, maxY: 94 },
  { minX: 66, maxX: 94, minY: 66, maxY: 94 },
  { minX: 16, maxX: 84, minY: 17, maxY: 23 }, { minX: 16, maxX: 84, minY: 47, maxY: 53 },
  { minX: 16, maxX: 84, minY: 77, maxY: 83 }, { minX: 17, maxX: 23, minY: 17, maxY: 83 },
  { minX: 47, maxX: 53, minY: 17, maxY: 83 }, { minX: 77, maxX: 83, minY: 17, maxY: 83 },
]);
const NAVIGATION_NODES = Object.freeze([
  { id: "bridge", room: "Bridge", x: 20, y: 20 }, { id: "top-left", x: 36, y: 20 }, { id: "top-center", x: 50, y: 20 }, { id: "top-right", x: 64, y: 20 }, { id: "medbay", room: "Medbay", x: 80, y: 20 },
  { id: "left-center", x: 20, y: 50 }, { id: "west-hub", x: 36, y: 50 }, { id: "cafeteria", room: "Cafeteria", x: 50, y: 50 }, { id: "east-hub", x: 64, y: 50 }, { id: "right-center", x: 80, y: 50 },
  { id: "reactor", room: "Reactor", x: 20, y: 80 }, { id: "bottom-left", x: 36, y: 80 }, { id: "bottom-center", x: 50, y: 80 }, { id: "bottom-right", x: 64, y: 80 }, { id: "engine", room: "Engine Room", x: 80, y: 80 },
]);
const NAVIGATION_LINKS = Object.freeze([
  ["bridge", "top-left"], ["top-left", "top-center"], ["top-center", "top-right"], ["top-right", "medbay"],
  ["left-center", "west-hub"], ["west-hub", "cafeteria"], ["cafeteria", "east-hub"], ["east-hub", "right-center"],
  ["reactor", "bottom-left"], ["bottom-left", "bottom-center"], ["bottom-center", "bottom-right"], ["bottom-right", "engine"],
  ["bridge", "left-center"], ["left-center", "reactor"], ["top-left", "west-hub"], ["west-hub", "bottom-left"],
  ["top-center", "cafeteria"], ["cafeteria", "bottom-center"], ["top-right", "east-hub"], ["east-hub", "bottom-right"],
  ["medbay", "right-center"], ["right-center", "engine"],
]);
const NAVIGATION_GRAPH = new Map(NAVIGATION_NODES.map((node) => [node.id, []]));
NAVIGATION_LINKS.forEach(([from, to]) => { NAVIGATION_GRAPH.get(from).push(to); NAVIGATION_GRAPH.get(to).push(from); });
const NAVIGATION_NODE_BY_ID = new Map(NAVIGATION_NODES.map((node) => [node.id, node]));

function isInsideWalkableArea(x, y, margin = 0) {
  return WALKABLE_AREAS.some((area) => x >= area.minX + margin && x <= area.maxX - margin && y >= area.minY + margin && y <= area.maxY - margin);
}

function nearestNavigationNode(x, y) {
  return NAVIGATION_NODES.reduce((nearest, node) => {
    const distance = Math.hypot(x - node.x, y - node.y);
    return distance < nearest.distance ? { node, distance } : nearest;
  }, { node: NAVIGATION_NODES[0], distance: Infinity }).node;
}

function navigationPath(x, y, targetRoom) {
  const target = NAVIGATION_NODES.find((node) => node.room === targetRoom) || (targetRoom === "Corridors" ? NAVIGATION_NODE_BY_ID.get("top-center") : NAVIGATION_NODE_BY_ID.get("cafeteria"));
  const start = nearestNavigationNode(x, y);
  if (start.id === target.id) return [];
  const queue = [start.id]; const previous = new Map([[start.id, null]]);
  while (queue.length) {
    const current = queue.shift();
    if (current === target.id) break;
    NAVIGATION_GRAPH.get(current).forEach((neighbor) => { if (!previous.has(neighbor)) { previous.set(neighbor, current); queue.push(neighbor); } });
  }
  if (!previous.has(target.id)) return [target];
  const path = []; let current = target.id;
  while (current && current !== start.id) { path.unshift(NAVIGATION_NODE_BY_ID.get(current)); current = previous.get(current); }
  return path;
}

function approach(current, target, amount) {
  if (current < target) return Math.min(current + amount, target);
  return Math.max(current - amount, target);
}

function resolvePlayerCollisions(state, actor, previousX, previousY) {
  for (const other of state.players) {
    if (other.id === actor.id || !other.alive || other.ghost || other.inVent) continue;
    const dx = actor.x - other.x; const dy = actor.y - other.y; const distance = Math.hypot(dx, dy);
    if (distance >= PLAYER_RADIUS * 2 || distance === 0) continue;
    const push = (PLAYER_RADIUS * 2 - distance) / distance;
    const nextX = actor.x + dx * push * 0.5; const nextY = actor.y + dy * push * 0.5;
    if (isInsideWalkableArea(nextX, nextY, PLAYER_RADIUS)) { actor.x = nextX; actor.y = nextY; }
    else { actor.x = previousX; actor.y = previousY; actor.vx = 0; actor.vy = 0; }
  }
}

function moveWithPhysics(state, actor, inputX, inputY, deltaSeconds) {
  const inputLength = Math.hypot(inputX, inputY) || 1;
  const directionX = inputX / inputLength; const directionY = inputY / inputLength;
  const hasInput = Math.hypot(inputX, inputY) > 0.01;
  const targetVx = hasInput ? directionX * PLAYER_MAX_SPEED : 0;
  const targetVy = hasInput ? directionY * PLAYER_MAX_SPEED : 0;
  const rate = hasInput ? PLAYER_ACCELERATION : PLAYER_FRICTION;
  actor.vx = approach(Number(actor.vx || 0), targetVx, rate * deltaSeconds);
  actor.vy = approach(Number(actor.vy || 0), targetVy, rate * deltaSeconds);
  if (Math.abs(actor.vx) > 0.05 || Math.abs(actor.vy) > 0.05) actor.heading = Math.atan2(actor.vy, actor.vx);
  const previousX = actor.x; const previousY = actor.y;
  const nextX = actor.x + actor.vx * deltaSeconds; const nextY = actor.y + actor.vy * deltaSeconds;
  if (isInsideWalkableArea(nextX, actor.y, PLAYER_RADIUS)) actor.x = nextX; else actor.vx = 0;
  if (isInsideWalkableArea(actor.x, nextY, PLAYER_RADIUS)) actor.y = nextY; else actor.vy = 0;
  resolvePlayerCollisions(state, actor, previousX, previousY);
  actor.x = clamp(actor.x, 6, 94); actor.y = clamp(actor.y, 8, 92); actor.room = roomForPosition(actor.x, actor.y);
}

function advanceNpcBehavior(state, excludedId = null, deltaSeconds = 0.25) {
  if (state.status !== "playing" || state.meeting) return;
  state.npcTick = Number(state.npcTick || 0) + 1;
  const delta = Math.max(0.05, Math.min(0.5, Number(deltaSeconds) || 0.25));
  const excludedPlayers = excludedId instanceof Set ? excludedId : new Set(excludedId ? [excludedId] : []);
  state.players.filter((player) => !excludedPlayers.has(player.id) && player.alive && !player.ghost && !player.inVent).forEach((npc) => {
    const task = currentTask(npc); if (!task) return;
    if (npc.room !== task.room) {
      const waypoint = navigationPath(npc.x, npc.y, task.room)[0] || { x: ROOM_CENTERS[task.room][0], y: ROOM_CENTERS[task.room][1] };
      moveWithPhysics(state, npc, waypoint.x - npc.x, waypoint.y - npc.y, delta);
      if (state.npcTick % 12 === 0) addEvent(state, `${npc.name} walked toward ${task.room}.`, "npc-move", npc.id);
      return;
    }
    moveWithPhysics(state, npc, 0, 0, delta);
    if (!npc.activeTaskId) { npc.activeTaskId = task.id; npc.taskProgress = 0; if (state.npcTick % 3 === 0) addEvent(state, `${npc.name} started working in ${task.room}.`, "npc-task", npc.id); }
    if (state.npcTick % 8 !== 0) return;
    npc.taskProgress = Math.min(task.steps, Number(npc.taskProgress || 0) + 1);
    if (npc.taskProgress >= task.steps) { npc.completedTaskIds.push(task.id); npc.activeTaskId = null; npc.taskProgress = 0; addEvent(state, `${npc.name} finished “${task.name}”.`, "task", npc.id); }
  });
  evaluateWinner(state);
}
function move(state, actorId, action) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor); if (actor.inVent) throw new Error("Come out of the vent before walking around the ship.");
  const delta = Math.max(0.03, Math.min(0.2, Number(action.dtMs) / 1000 || 0.08));
  if (Number.isFinite(Number(action.x)) && Number.isFinite(Number(action.y))) {
    const targetX = clamp(Number(action.x), 6, 94); const targetY = clamp(Number(action.y), 8, 92);
    moveWithPhysics(state, actor, targetX - actor.x, targetY - actor.y, delta);
  } else if (Number.isFinite(Number(action.inputX)) || Number.isFinite(Number(action.inputY)) || Number.isFinite(Number(action.dx)) || Number.isFinite(Number(action.dy))) {
    moveWithPhysics(state, actor, Number(action.inputX ?? action.dx ?? 0), Number(action.inputY ?? action.dy ?? 0), delta);
  }
  else if (ROOMS.includes(action.room)) { [actor.x, actor.y] = ROOM_CENTERS[action.room]; actor.vx = 0; actor.vy = 0; }
  else throw new Error("Click the map or use a movement control.");
  actor.room = roomForPosition(actor.x, actor.y); if (actor.activeTaskId) { actor.activeTaskId = null; actor.taskProgress = 0; }
  return addEvent(state, `${actor.name} moved through the ship.`, "move", actor.id);
}

function findVent(id) { const vent = VENTS.find((candidate) => candidate.id === id); if (!vent) throw new Error("That vent is not on the ship."); return vent; }
function closestVent(actor) { return VENTS.reduce((best, vent) => { const distance = Math.hypot(actor.x - vent.x, actor.y - vent.y); return distance < best.distance ? { vent, distance } : best; }, { vent: VENTS[0], distance: Infinity }); }
function enterVent(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor); if (!["engineer", "killer"].includes(actor.role)) throw new Error("Only the engineer or a killer can use vents.");
  if (actor.inVent) throw new Error("You are already inside the vent network."); const nearest = closestVent(actor); if (nearest.distance > 18) throw new Error("Move closer to a vent before entering it.");
  actor.inVent = true; actor.ventId = nearest.vent.id; actor.room = "Vent Network"; return addEvent(state, `${actor.name} entered the vent network.`, "vent-enter", actor.id);
}
function travelVent(state, actorId, ventId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor); if (!actor.inVent) throw new Error("Enter a vent before traveling through the network.");
  const vent = findVent(ventId); actor.ventId = vent.id; actor.x = vent.x; actor.y = vent.y; actor.room = "Vent Network"; return addEvent(state, `${actor.name} traveled through the vent network.`, "vent-travel", actor.id);
}
function exitVent(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor); if (!actor.inVent) throw new Error("You are not inside the vent network.");
  const vent = findVent(actor.ventId); actor.inVent = false; actor.ventId = null; actor.x = clamp(vent.x + 4, 6, 94); actor.y = clamp(vent.y + 3, 8, 92); actor.room = vent.room; return addEvent(state, `${actor.name} came out of a vent.`, "vent-exit", actor.id);
}

function eliminate(state, actorId, targetId) {
  assertFree(state); const actor = findPlayer(state, actorId); const target = findPlayer(state, targetId); assertLiving(actor); assertLiving(target);
  if (actor.role !== "killer") throw new Error("Only a killer can eliminate someone."); if (actor.id === target.id) throw new Error("You cannot eliminate yourself.");
  target.alive = false; target.ghost = true; target.inVent = false; target.ventId = null; const item = addEvent(state, `${target.name} was eliminated and is now a ghost.`, "eliminate", actor.id, target.id); evaluateWinner(state); return item;
}
function eject(state, actorId, targetId) {
  assertFree(state); const actor = findPlayer(state, actorId); const target = findPlayer(state, targetId); assertLiving(actor); assertLiving(target);
  if (actor.role !== "police") throw new Error("Only the police can use the direct eject action."); if (actor.id === target.id) throw new Error("Choose another player.");
  target.alive = false; target.ghost = true; target.inVent = false; target.ventId = null; if (target.role !== "killer") { actor.alive = false; actor.ghost = true; }
  const item = addEvent(state, target.role === "killer" ? `${target.name} was ejected by the police.` : `${target.name} was innocent, so the police went out too.`, "eject", actor.id, target.id); evaluateWinner(state); return item;
}
function revive(state, actorId, targetId) {
  assertFree(state); const actor = findPlayer(state, actorId); const target = findPlayer(state, targetId); assertLiving(actor);
  if (actor.role !== "healer") throw new Error("Only the healer can revive a ghost."); if (state.healerUsed) throw new Error("The healer already used their one revive."); if (!target.ghost) throw new Error("Choose a ghost to bring back.");
  state.healerUsed = true; target.alive = true; target.ghost = false; target.inVent = false; target.ventId = null; return addEvent(state, `${target.name} came back from the dead.`, "revive", actor.id, target.id);
}
function sabotage(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor); if (actor.role !== "killer") throw new Error("Only a killer can trigger a ship problem."); if (state.sabotage) throw new Error("A ship problem is already active.");
  state.sabotage = { id: "reactor-power", label: "Reactor power failure", room: "Reactor", startedBy: actor.id, startedAt: new Date().toISOString() }; return addEvent(state, `${actor.name} triggered a ship problem.`, "sabotage", actor.id);
}
function repair(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor); if (!state.sabotage) throw new Error("There is no active ship problem."); if (actor.room !== state.sabotage.room) throw new Error(`Go to ${state.sabotage.room} to repair the ship problem.`);
  const room = state.sabotage.room; state.sabotage = null; return addEvent(state, `${actor.name} repaired the ${room} system.`, "repair", actor.id);
}

function callMeeting(state, actorId, reason, bodyId = null) {
  assertPlaying(state); if (state.meeting) throw new Error("A meeting is already happening."); const actor = findPlayer(state, actorId); assertLiving(actor); if (actor.inVent) throw new Error("Come out of the vent before calling a meeting.");
  if (reason === "report") { const body = findPlayer(state, bodyId); if (!body.ghost) throw new Error("Only a ghost can be reported as a body."); if (body.room !== actor.room) throw new Error(`The body is in ${body.room}. Move there before reporting it.`); if (state.reportedBodyIds.includes(body.id)) throw new Error("That body was already reported."); state.reportedBodyIds.push(body.id); }
  state.meeting = { reason, bodyId, calledBy: actor.id, votes: {}, eligiblePlayerIds: livingPlayers(state).map((player) => player.id) };
  return addEvent(state, reason === "report" ? `${actor.name} reported a body. Meeting called.` : `${actor.name} pressed the emergency button. Meeting called.`, "meeting", actor.id, bodyId);
}
function npcVote(state, voterId, meeting) { const suspect = state.players.find((player) => player.role === "killer" && player.alive && !player.ghost && player.id !== voterId); const index = meeting.eligiblePlayerIds.indexOf(voterId); return suspect && meeting.reason === "report" && index % 3 !== 0 ? suspect.id : "skip"; }
function resolveMeeting(state) {
  if (!state.meeting) throw new Error("There is no meeting to resolve."); const meeting = state.meeting; meeting.eligiblePlayerIds.forEach((voterId) => { if (!meeting.votes[voterId]) meeting.votes[voterId] = npcVote(state, voterId, meeting); });
  const counts = {}; Object.values(meeting.votes).forEach((choice) => { counts[choice] = (counts[choice] || 0) + 1; }); const max = Math.max(...Object.values(counts), 0); const winners = Object.entries(counts).filter(([, count]) => count === max).map(([choice]) => choice); let ejectedId = null;
  if (winners.length === 1 && winners[0] !== "skip") { const target = findPlayer(state, winners[0]); target.alive = false; target.ghost = true; target.inVent = false; target.ventId = null; ejectedId = target.id; addEvent(state, `${target.name} was voted out of the ship.`, "vote-result", null, target.id); }
  else addEvent(state, winners.length > 1 ? "The vote tied, so nobody was ejected." : "The crew skipped the vote.", "vote-result");
  state.lastMeeting = { reason: meeting.reason, votes: counts, ejectedId }; state.meeting = null; evaluateWinner(state); return state.events[0];
}
function vote(state, actorId, choice) {
  assertPlaying(state); if (!state.meeting) throw new Error("Call a meeting before voting."); const actor = findPlayer(state, actorId); assertLiving(actor); if (!state.meeting.eligiblePlayerIds.includes(actor.id)) throw new Error("You cannot vote in this meeting.");
  if (choice !== "skip") { const target = findPlayer(state, choice); if (!target.alive || target.ghost) throw new Error("You can only vote for a living player."); }
  state.meeting.votes[actor.id] = choice; addEvent(state, `${actor.name} cast a vote.`, "vote", actor.id, choice === "skip" ? null : choice); if (state.meeting.eligiblePlayerIds.every((id) => state.meeting.votes[id])) return resolveMeeting(state); return state.events[0];
}

function applyAction(state, action) {
  switch (action.type) {
    case "move": return move(state, action.actorId, action);
    case "task": return completeTask(state, action.actorId);
    case "start-task": return startTask(state, action.actorId);
    case "task-interact": return interactTask(state, action.actorId, action);
    case "eliminate": return eliminate(state, action.actorId, action.targetId);
    case "eject": return eject(state, action.actorId, action.targetId);
    case "revive": return revive(state, action.actorId, action.targetId);
    case "vent":
    case "vent-enter": return enterVent(state, action.actorId);
    case "vent-travel": return travelVent(state, action.actorId, action.ventId);
    case "vent-exit": return exitVent(state, action.actorId);
    case "sabotage": return sabotage(state, action.actorId);
    case "repair": return repair(state, action.actorId);
    case "report": return callMeeting(state, action.actorId, "report", action.bodyId);
    case "emergency": return callMeeting(state, action.actorId, "emergency");
    case "vote": return vote(state, action.actorId, action.choice);
    case "resolve-meeting": return resolveMeeting(state);
    case "ghost": { const actor = findPlayer(state, action.actorId); if (!actor.ghost) throw new Error("Only ghosts can send a spectral ping."); return addEvent(state, `${actor.name} sent a spectral ping.`, "ghost", actor.id); }
    default: throw new Error("That ship action is not available.");
  }
}

function getRules() {
  return {
    goal: "Learn to play nice, notice what others do, and stay a little tricky.", playerCount: 20,
    rolePrivacy: "Each player sees only their own role.", localView: `Your camera follows you. You see your own position and nearby ship activity within ${LOCAL_VIEW_RADIUS} map units.`,
    win: ["Innocents win when every innocent finishes every task.", "Killers win when living killers match or outnumber living non-killers."],
    sabotage: "Killers can trigger a reactor power failure. Any living player can repair it from Reactor.",
    roles: Object.entries(ROLES).map(([id, role]) => ({ id, ...role })), rooms: ROOMS, vents: VENTS,
    controls: "Move to the room shown on your task card, start the station, then interact with it several times to finish. Use arrow keys/WASD or the directional pad. Report bodies or press emergency to meet.",
    tasks: TASK_LIBRARY,
  };
}
function getTaskSummary(state) { return state.players.map((player) => ({ name: player.name, role: ROLES[player.role].label, room: player.room, alive: player.alive, ghost: player.ghost, tasks: player.tasks.map((task) => ({ name: task.name, room: task.room, done: player.completedTaskIds.includes(task.id) })) })); }

module.exports = { ROLES, ROOMS, VENTS, LOCAL_VIEW_RADIUS, TASK_LIBRARY, TASKS, createInitialState, cloneState, cloneStateForViewer, applyAction, advanceNpcBehavior, evaluateWinner, getRules, getTaskSummary, taskIsComplete };

const ROLES = Object.freeze({
  police: { label: "Police", color: "#ff6b6b", rule: "Eject one suspect. If they are innocent, you go out with them." },
  healer: { label: "Healer", color: "#5eead4", rule: "Bring one ghost back to life once per game." },
  engineer: { label: "Engineer", color: "#60a5fa", rule: "Use the vent network to move between rooms." },
  innocent: { label: "Innocent", color: "#fbbf24", rule: "Finish every task. All innocents completing tasks wins the game." },
  killer: { label: "Killer / Imposter", color: "#c084fc", rule: "Eliminate players, use vents, and match or outnumber everyone else." },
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

const TASKS = [
  ["Check the cameras", "Log the ship report"], ["Sort the med kits", "Calibrate the scanner"], ["Tune the engine", "Patch a power line"],
  ["Inspect the reactor", "Align the fuel cells"], ["Check the wires", "Read the radar"], ["Restock the snacks", "Upload the star map"],
  ["Polish the badge", "Read the radar"], ["Tune the antenna", "Stamp the logs"], ["Sort the bandages", "Scan the samples"],
  ["Refill the oxygen", "Check the lights"], ["Clean the tables", "Count the snacks"], ["Upload the map", "Organize the chairs"],
  ["Fix the music", "Check the doors"], ["Start the coolant", "Match the gauges"], ["Test the alarm", "Sweep the floor"],
  ["Patch the pipes", "Charge the battery"], ["Count the bolts", "Cool the engine"], ["Carry the samples", "Check the hallway"],
  ["Route the cables", "Mark the exits"], ["Deliver the package", "Read the mission"],
];

let nextEventId = 1;
function makeEvent(text, type, actorId = null, targetId = null) { return { id: nextEventId++, type, text, actorId, targetId, at: new Date().toISOString() }; }

function createInitialState() {
  nextEventId = 1;
  const players = PLAYER_BLUEPRINTS.map(([id, name, role, room, x, y, color], index) => ({
    id, name, role, room, x, y, color, tasks: TASKS[index], completedTaskIds: [], alive: true, ghost: false, inVent: false, ventId: null,
  }));
  return {
    round: 1, status: "playing", winner: null, healerUsed: false, sabotage: null, meeting: null, lastMeeting: null, reportedBodyIds: [], players,
    events: [makeEvent("The ship is ready. Move around, finish tasks, and watch the live feed.", "start")],
    broadcasts: [{ id: 1, source: "Ship AI", message: "Welcome aboard! Ask for rules or tasks, then explore the ship.", at: new Date().toISOString() }],
  };
}

function cloneState(state) { return JSON.parse(JSON.stringify(state)); }
function cloneStateForViewer(state, viewerId) {
  const visible = cloneState(state);
  const viewer = state.players.find((player) => player.id === viewerId);
  visible.players = visible.players.map((player) => {
    if (player.id === viewerId) return player;
    const distance = viewer && Number.isFinite(player.x) && Number.isFinite(player.y)
      ? Math.hypot(player.x - viewer.x, player.y - viewer.y)
      : Infinity;
    const nearby = distance <= LOCAL_VIEW_RADIUS && !player.inVent;
    return nearby
      ? { ...player, role: null, nearby: true }
      : { ...player, role: null, room: null, x: null, y: null, inVent: false, ventId: null, nearby: false };
  });
  visible.events = visible.events.map((event) => {
    if (event.actorId === viewerId || !["move", "vent-enter", "vent-travel", "vent-exit"].includes(event.type)) return event;
    const actor = state.players.find((player) => player.id === event.actorId);
    const distance = viewer && actor && Number.isFinite(actor.x) && Number.isFinite(actor.y)
      ? Math.hypot(actor.x - viewer.x, actor.y - viewer.y)
      : Infinity;
    return distance <= LOCAL_VIEW_RADIUS
      ? event
      : { ...event, text: `${actor?.name || "Someone"} moved somewhere out of sight.` };
  });
  return visible;
}
function findPlayer(state, playerId) {
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new Error("That player is not on the ship.");
  return player;
}
function assertPlaying(state) { if (state.status !== "playing") throw new Error("The round is over. Reset the ship to play again."); }
function assertFree(state) { assertPlaying(state); if (state.meeting) throw new Error("A meeting is active. Cast a vote before doing another action."); }
function assertLiving(player) { if (!player.alive || player.ghost) throw new Error(`${player.name} is a ghost and cannot do that.`); }
function addEvent(state, text, type, actorId = null, targetId = null) { const event = makeEvent(text, type, actorId, targetId); state.events.unshift(event); state.events = state.events.slice(0, 40); return event; }
function livingPlayers(state) { return state.players.filter((player) => player.alive && !player.ghost); }
function taskIsComplete(player) { return player.completedTaskIds.length >= player.tasks.length; }
function clamp(value, minimum, maximum) { return Math.max(minimum, Math.min(maximum, value)); }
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
  if (state.winner && state.status !== "won") {
    state.status = "won";
    addEvent(state, state.winner === "innocents" ? "The crew wins! Every innocent completed every task." : "The killers win! They now match or outnumber the rest of the crew.", "win");
  }
  return state.winner;
}

function completeTask(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor);
  const task = actor.tasks[actor.completedTaskIds.length];
  if (!task) throw new Error(`${actor.name} has finished every task.`);
  actor.completedTaskIds.push(actor.completedTaskIds.length);
  const event = addEvent(state, `${actor.name} finished “${task}”.`, "task", actor.id); evaluateWinner(state); return event;
}

function move(state, actorId, action) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor);
  if (actor.inVent) throw new Error("Choose a vent or come out before walking around the ship.");
  if (Number.isFinite(Number(action.x)) && Number.isFinite(Number(action.y))) {
    actor.x = clamp(Number(action.x), 6, 94); actor.y = clamp(Number(action.y), 8, 92);
  } else if (Number.isFinite(Number(action.dx)) || Number.isFinite(Number(action.dy))) {
    actor.x = clamp(actor.x + Number(action.dx || 0), 6, 94); actor.y = clamp(actor.y + Number(action.dy || 0), 8, 92);
  } else if (ROOMS.includes(action.room)) {
    const centers = { Bridge: [20, 20], Medbay: [80, 20], Cafeteria: [50, 50], Reactor: [20, 80], "Engine Room": [80, 80], Corridors: [50, 28] };
    [actor.x, actor.y] = centers[action.room];
  } else throw new Error("Click the map or use a movement control.");
  actor.room = roomForPosition(actor.x, actor.y);
  return addEvent(state, `${actor.name} moved through the ${actor.room}.`, "move", actor.id);
}

function findVent(ventId) { const vent = VENTS.find((candidate) => candidate.id === ventId); if (!vent) throw new Error("That vent is not on the ship."); return vent; }
function closestVent(actor) { return VENTS.reduce((best, vent) => { const distance = Math.hypot(actor.x - vent.x, actor.y - vent.y); return distance < best.distance ? { vent, distance } : best; }, { vent: VENTS[0], distance: Infinity }).vent; }
function enterVent(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor);
  if (actor.role !== "engineer" && actor.role !== "killer") throw new Error("Only the engineer or a killer can use vents.");
  if (actor.inVent) throw new Error("You are already inside the vent network.");
  const vent = closestVent(actor); actor.inVent = true; actor.ventId = vent.id; actor.room = "Vent Network";
  return addEvent(state, `${actor.name} slipped into the vent network.`, "vent-enter", actor.id);
}
function travelVent(state, actorId, ventId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor);
  if (!actor.inVent) throw new Error("Enter a vent before traveling through the network.");
  const vent = findVent(ventId); actor.ventId = vent.id; actor.x = vent.x; actor.y = vent.y; actor.room = "Vent Network";
  return addEvent(state, `${actor.name} traveled through the vent network.`, "vent-travel", actor.id);
}
function exitVent(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor);
  if (!actor.inVent) throw new Error("You are not inside the vent network.");
  const vent = findVent(actor.ventId); actor.inVent = false; actor.ventId = null; actor.x = clamp(vent.x + 4, 6, 94); actor.y = clamp(vent.y + 3, 8, 92); actor.room = vent.room;
  return addEvent(state, `${actor.name} came out of a vent in ${vent.room}.`, "vent-exit", actor.id);
}

function startSabotage(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor);
  if (actor.role !== "killer") throw new Error("Only a killer can sabotage the ship.");
  if (state.sabotage) throw new Error("A ship problem is already active.");
  state.sabotage = { id: "reactor-power", label: "Reactor power failure", room: "Reactor", startedBy: actor.id, startedAt: new Date().toISOString() };
  return addEvent(state, `${actor.name} triggered a ship problem. The crew should find and repair it.`, "sabotage", actor.id);
}

function repairSabotage(state, actorId) {
  assertFree(state); const actor = findPlayer(state, actorId); assertLiving(actor);
  if (!state.sabotage) throw new Error("There is no active ship problem.");
  if (actor.room !== state.sabotage.room) throw new Error(`Go to ${state.sabotage.room} to repair the ship problem.`);
  const repaired = state.sabotage;
  state.sabotage = null;
  return addEvent(state, `${actor.name} repaired the ${repaired.room} system.`, "repair", actor.id);
}

function eliminate(state, actorId, targetId) {
  assertFree(state); const actor = findPlayer(state, actorId); const target = findPlayer(state, targetId); assertLiving(actor); assertLiving(target);
  if (actor.role !== "killer") throw new Error("Only a killer can eliminate someone.");
  if (actor.id === target.id) throw new Error("You cannot eliminate yourself.");
  target.alive = false; target.ghost = true; target.inVent = false; target.ventId = null;
  const event = addEvent(state, `${target.name} was eliminated and is now a ghost.`, "eliminate", actor.id, target.id); evaluateWinner(state); return event;
}
function eject(state, actorId, targetId) {
  assertFree(state); const actor = findPlayer(state, actorId); const target = findPlayer(state, targetId); assertLiving(actor); assertLiving(target);
  if (actor.role !== "police") throw new Error("Only the police can use the direct eject action.");
  if (actor.id === target.id) throw new Error("Choose another player.");
  target.alive = false; target.ghost = true; target.inVent = false; target.ventId = null;
  if (target.role !== "killer") { actor.alive = false; actor.ghost = true; }
  const event = addEvent(state, target.role === "killer" ? `${target.name} was ejected by the police.` : `${target.name} was innocent, so the police went out too.`, "eject", actor.id, target.id); evaluateWinner(state); return event;
}
function revive(state, actorId, targetId) {
  assertFree(state); const actor = findPlayer(state, actorId); const target = findPlayer(state, targetId); assertLiving(actor);
  if (actor.role !== "healer") throw new Error("Only the healer can revive a ghost.");
  if (state.healerUsed) throw new Error("The healer already used their one revive.");
  if (!target.ghost) throw new Error("Choose a ghost to bring back.");
  state.healerUsed = true; target.alive = true; target.ghost = false; target.inVent = false; target.ventId = null;
  return addEvent(state, `${target.name} came back from the dead.`, "revive", actor.id, target.id);
}

function callMeeting(state, actorId, reason, bodyId = null) {
  assertPlaying(state); if (state.meeting) throw new Error("A meeting is already happening.");
  const actor = findPlayer(state, actorId); assertLiving(actor); if (actor.inVent) throw new Error("Come out of the vent before calling a meeting.");
  if (reason === "report") {
    const body = findPlayer(state, bodyId);
    if (!body.ghost) throw new Error("Only a ghost can be reported as a body.");
    if (state.reportedBodyIds.includes(body.id)) throw new Error("That body was already reported.");
    state.reportedBodyIds.push(body.id);
  }
  state.meeting = { reason, bodyId, calledBy: actor.id, votes: {}, eligiblePlayerIds: livingPlayers(state).map((player) => player.id) };
  return addEvent(state, reason === "report" ? `${actor.name} reported a body. Meeting called.` : `${actor.name} pressed the emergency button. Meeting called.`, "meeting", actor.id, bodyId);
}
function npcVote(state, voterId, meeting) {
  const suspect = state.players.find((player) => player.role === "killer" && player.alive && !player.ghost && player.id !== voterId);
  const index = meeting.eligiblePlayerIds.indexOf(voterId);
  return suspect && meeting.reason === "report" && index % 3 !== 0 ? suspect.id : "skip";
}
function resolveMeeting(state) {
  if (!state.meeting) throw new Error("There is no meeting to resolve.");
  const meeting = state.meeting; meeting.eligiblePlayerIds.forEach((voterId) => { if (!meeting.votes[voterId]) meeting.votes[voterId] = npcVote(state, voterId, meeting); });
  const counts = {}; Object.values(meeting.votes).forEach((choice) => { counts[choice] = (counts[choice] || 0) + 1; });
  const max = Math.max(...Object.values(counts), 0); const winners = Object.entries(counts).filter(([, count]) => count === max).map(([choice]) => choice); let ejectedId = null;
  if (winners.length === 1 && winners[0] !== "skip") {
    const target = findPlayer(state, winners[0]); target.alive = false; target.ghost = true; target.inVent = false; target.ventId = null; ejectedId = target.id;
    addEvent(state, `${target.name} was voted out of the ship.`, "vote-result", null, target.id);
  } else addEvent(state, winners.length > 1 ? "The vote tied, so nobody was ejected." : "The crew skipped the vote.", "vote-result");
  state.lastMeeting = { reason: meeting.reason, votes: counts, ejectedId }; state.meeting = null; evaluateWinner(state); return state.events[0];
}
function vote(state, actorId, choice) {
  assertPlaying(state); if (!state.meeting) throw new Error("Call a meeting before voting.");
  const actor = findPlayer(state, actorId); assertLiving(actor); if (!state.meeting.eligiblePlayerIds.includes(actor.id)) throw new Error("You cannot vote in this meeting.");
  if (choice !== "skip") { const target = findPlayer(state, choice); if (!target.alive || target.ghost) throw new Error("You can only vote for a living player."); }
  state.meeting.votes[actor.id] = choice; addEvent(state, `${actor.name} cast a vote.`, "vote", actor.id, choice === "skip" ? null : choice);
  if (state.meeting.eligiblePlayerIds.every((id) => state.meeting.votes[id])) return resolveMeeting(state); return state.events[0];
}

function applyAction(state, action) {
  switch (action.type) {
    case "move": return move(state, action.actorId, action);
    case "task": return completeTask(state, action.actorId);
    case "eliminate": return eliminate(state, action.actorId, action.targetId);
    case "eject": return eject(state, action.actorId, action.targetId);
    case "revive": return revive(state, action.actorId, action.targetId);
    case "vent":
    case "vent-enter": return enterVent(state, action.actorId);
    case "vent-travel": return travelVent(state, action.actorId, action.ventId);
    case "vent-exit": return exitVent(state, action.actorId);
    case "sabotage": return startSabotage(state, action.actorId);
    case "repair": return repairSabotage(state, action.actorId);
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
    rolePrivacy: "Each player sees only their own role.",
    localView: `The camera stays zoomed in on your area. You can only see your own location and nearby ship activity within ${LOCAL_VIEW_RADIUS} map units.`,
    win: ["Innocents win when every innocent finishes every task.", "Killers win when living killers match or outnumber living non-killers."],
    sabotage: "Killers can trigger a reactor power failure. Any living player can repair it from the Reactor room.",
    roles: Object.entries(ROLES).map(([id, role]) => ({ id, ...role })), rooms: ROOMS, vents: VENTS,
    controls: "Click your nearby map area or use arrow keys/WASD to move. Report bodies or press emergency to meet.",
  };
}
function getTaskSummary(state) { return state.players.map((player) => ({ name: player.name, role: ROLES[player.role].label, room: player.room, alive: player.alive, ghost: player.ghost, tasks: player.tasks.map((task, index) => ({ name: task, done: player.completedTaskIds.includes(index) })) })); }

module.exports = { ROLES, ROOMS, VENTS, LOCAL_VIEW_RADIUS, createInitialState, cloneState, cloneStateForViewer, applyAction, evaluateWinner, getRules, getTaskSummary, taskIsComplete };

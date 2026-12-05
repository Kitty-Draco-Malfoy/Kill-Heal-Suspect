const ROLES = Object.freeze({
  police: {
    label: "Police",
    color: "#ff6b6b",
    rule: "Choose one player to eject. If they are innocent, you are ejected too.",
  },
  healer: {
    label: "Healer",
    color: "#5eead4",
    rule: "Bring one ghost back to life one time per game.",
  },
  engineer: {
    label: "Engineer",
    color: "#60a5fa",
    rule: "Vent to the Engine Room to make a quick escape.",
  },
  innocent: {
    label: "Innocent",
    color: "#fbbf24",
    rule: "Finish every task. All innocents completing tasks makes the crew win.",
  },
  killer: {
    label: "Killer / Imposter",
    color: "#c084fc",
    rule: "Eliminate players, use vents, and match or outnumber everyone else.",
  },
});

const ROOMS = Object.freeze([
  "Bridge",
  "Medbay",
  "Cafeteria",
  "Reactor",
  "Engine Room",
  "Corridors",
]);

const VENTS = Object.freeze([
  { id: "bridge", label: "Bridge Vent", room: "Bridge", x: 20, y: 20 },
  { id: "medbay", label: "Medbay Vent", room: "Medbay", x: 80, y: 20 },
  { id: "reactor", label: "Reactor Vent", room: "Reactor", x: 20, y: 80 },
  { id: "engine", label: "Engine Vent", room: "Engine Room", x: 80, y: 80 },
  { id: "cafeteria", label: "Cafeteria Vent", room: "Cafeteria", x: 50, y: 50 },
]);

const PLAYER_BLUEPRINTS = [
  ["riley", "Riley", "police", "Bridge", 17, 18, "Check the cameras", "Log the ship report", "#e53935"],
  ["maya", "Maya", "healer", "Medbay", 82, 18, "Sort the med kits", "Calibrate the scanner", "#26c6da"],
  ["quinn", "Quinn", "engineer", "Engine Room", 82, 82, "Tune the engine", "Patch a power line", "#42a5f5"],
  ["jax", "Jax", "killer", "Reactor", 18, 82, "Inspect the reactor", "Align the fuel cells", "#8e24aa"],
  ["skye", "Skye", "killer", "Corridors", 50, 27, "Check the wires", "Align the fuel cells", "#212121"],
  ["nova", "Nova", "innocent", "Cafeteria", 46, 47, "Restock the snacks", "Upload the star map", "#7cb342"],
  ["ash", "Ash", "innocent", "Bridge", 25, 24, "Polish the badge", "Read the radar", "#43a047"],
  ["blair", "Blair", "innocent", "Bridge", 28, 15, "Tune the antenna", "Stamp the logs", "#fdd835"],
  ["casey", "Casey", "innocent", "Medbay", 74, 23, "Sort the bandages", "Scan the samples", "#fb8c00"],
  ["drew", "Drew", "innocent", "Medbay", 86, 28, "Refill the oxygen", "Check the lights", "#f4511e"],
  ["eli", "Eli", "innocent", "Cafeteria", 56, 43, "Clean the tables", "Count the snacks", "#8d6e63"],
  ["fin", "Fin", "innocent", "Cafeteria", 43, 55, "Upload the map", "Organize the chairs", "#00acc1"],
  ["gray", "Gray", "innocent", "Cafeteria", 56, 54, "Fix the music", "Check the doors", "#90a4ae"],
  ["harper", "Harper", "innocent", "Reactor", 25, 74, "Start the coolant", "Match the gauges", "#3949ab"],
  ["ivy", "Ivy", "innocent", "Reactor", 14, 88, "Test the alarm", "Sweep the floor", "#d81b60"],
  ["jordan", "Jordan", "innocent", "Engine Room", 74, 75, "Patch the pipes", "Charge the battery", "#6d4c41"],
  ["kai", "Kai", "innocent", "Engine Room", 87, 88, "Count the bolts", "Cool the engine", "#00bfa5"],
  ["lennon", "Lennon", "innocent", "Corridors", 38, 30, "Carry the samples", "Check the hallway", "#7e57c2"],
  ["morgan", "Morgan", "innocent", "Corridors", 63, 70, "Route the cables", "Mark the exits", "#c0ca33"],
  ["parker", "Parker", "innocent", "Corridors", 67, 36, "Deliver the package", "Read the mission", "#1e88e5"],
];

const PLAYER_BLUEPRINT_OBJECTS = PLAYER_BLUEPRINTS.map(([id, name, role, room, x, y, taskA, taskB, color]) => ({
  id,
  name,
  role,
  room,
  x,
  y,
  color,
  tasks: [taskA, taskB],
}));

let nextEventId = 1;

function makeEvent(text, type, actorId = null, targetId = null) {
  return { id: nextEventId++, type, text, actorId, targetId, at: new Date().toISOString() };
}

function createInitialState() {
  nextEventId = 1;
  const players = PLAYER_BLUEPRINT_OBJECTS.map((blueprint) => ({
    ...blueprint,
    alive: true,
    ghost: false,
    inVent: false,
    ventId: null,
    completedTaskIds: [],
  }));

  return {
    round: 1,
    status: "playing",
    winner: null,
    healerUsed: false,
    meeting: null,
    lastMeeting: null,
    reportedBodyIds: [],
    players,
    events: [makeEvent("The ship is ready. Watch the tasks, trust your friends, and stay curious.", "start")],
    broadcasts: [{
      id: 1,
      source: "Ship AI",
      message: "Welcome aboard! Ask for rules or tasks, then click a player to try an action.",
      at: new Date().toISOString(),
    }],
  };
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function cloneStateForViewer(state, viewerId) {
  const visibleState = cloneState(state);
  visibleState.players = visibleState.players.map((player) => (
    player.id === viewerId ? player : { ...player, role: null }
  ));
  return visibleState;
}

function findPlayer(state, playerId) {
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new Error("That player is not on the ship.");
  return player;
}

function assertPlaying(state) {
  if (state.status !== "playing") throw new Error("The round is over. Reset the ship to play again.");
}

function assertFree(state) {
  assertPlaying(state);
  if (state.meeting) throw new Error("A meeting is active. Cast a vote before doing another action.");
}

function assertLiving(player) {
  if (!player.alive || player.ghost) throw new Error(`${player.name} is a ghost and cannot do that.`);
}

function addEvent(state, text, type, actorId = null, targetId = null) {
  const event = makeEvent(text, type, actorId, targetId);
  state.events.unshift(event);
  state.events = state.events.slice(0, 30);
  return event;
}

function taskIsComplete(player) {
  return player.completedTaskIds.length >= player.tasks.length;
}

function livingPlayers(state) {
  return state.players.filter((player) => player.alive && !player.ghost);
}

function evaluateWinner(state) {
  const killers = livingPlayers(state).filter((player) => player.role === "killer");
  const nonKillers = livingPlayers(state).filter((player) => player.role !== "killer");
  const innocents = state.players.filter((player) => player.role === "innocent");

  if (killers.length === 0 || innocents.every(taskIsComplete)) state.winner = "innocents";
  else if (killers.length >= nonKillers.length) state.winner = "killers";

  if (state.winner && state.status !== "won") {
    state.status = "won";
    addEvent(
      state,
      state.winner === "innocents"
        ? "The crew wins! The innocents kept the ship moving."
        : "The killers win! They now match or outnumber the rest of the crew.",
      "win"
    );
  }

  return state.winner;
}

function completeTask(state, actorId) {
  assertFree(state);
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  const nextTask = actor.tasks[actor.completedTaskIds.length];
  if (!nextTask) throw new Error(`${actor.name} has finished every task.`);

  actor.completedTaskIds.push(actor.completedTaskIds.length);
  const event = addEvent(state, `${actor.name} finished “${nextTask}”.`, "task", actor.id);
  evaluateWinner(state);
  return event;
}

function eliminate(state, actorId, targetId) {
  assertFree(state);
  const actor = findPlayer(state, actorId);
  const target = findPlayer(state, targetId);
  assertLiving(actor);
  if (actor.role !== "killer") throw new Error("Only the killer can eliminate someone.");
  assertLiving(target);
  if (actor.id === target.id) throw new Error("You cannot eliminate yourself.");

  target.alive = false;
  target.ghost = true;
  const event = addEvent(state, `${actor.name} eliminated ${target.name}. ${target.name} is now a ghost.`, "eliminate", actor.id, target.id);
  evaluateWinner(state);
  return event;
}

function eject(state, actorId, targetId) {
  assertFree(state);
  const actor = findPlayer(state, actorId);
  const target = findPlayer(state, targetId);
  assertLiving(actor);
  if (actor.role !== "police") throw new Error("Only the police can eject a suspect.");
  assertLiving(target);
  if (actor.id === target.id) throw new Error("Choose another player to eject.");

  target.alive = false;
  target.ghost = true;
  if (target.role === "killer") {
    const event = addEvent(state, `${actor.name} ejected ${target.name}. The suspect was a killer!`, "eject", actor.id, target.id);
    evaluateWinner(state);
    return event;
  }

  actor.alive = false;
  actor.ghost = true;
  const event = addEvent(state, `${actor.name} ejected ${target.name}, but they were innocent. Both became ghosts.`, "eject-miss", actor.id, target.id);
  evaluateWinner(state);
  return event;
}

function revive(state, actorId, targetId) {
  assertFree(state);
  const actor = findPlayer(state, actorId);
  const target = findPlayer(state, targetId);
  assertLiving(actor);
  if (actor.role !== "healer") throw new Error("Only the healer can revive a ghost.");
  if (state.healerUsed) throw new Error("The healer has already used their one revive.");
  if (!target.ghost) throw new Error("Choose a ghost to bring back.");

  state.healerUsed = true;
  target.alive = true;
  target.ghost = false;
  return addEvent(state, `${actor.name} brought ${target.name} back from the dead.`, "revive", actor.id, target.id);
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function roomForPosition(x, y) {
  if (x < 34 && y < 34) return "Bridge";
  if (x > 66 && y < 34) return "Medbay";
  if (x > 34 && x < 66 && y > 34 && y < 66) return "Cafeteria";
  if (x < 34 && y > 66) return "Reactor";
  if (x > 66 && y > 66) return "Engine Room";
  return "Corridors";
}

function findVent(ventId) {
  const vent = VENTS.find((candidate) => candidate.id === ventId);
  if (!vent) throw new Error("That vent is not on the ship.");
  return vent;
}

function closestVent(actor) {
  return VENTS.reduce((closest, vent) => {
    const distance = Math.hypot(actor.x - vent.x, actor.y - vent.y);
    return distance < closest.distance ? { vent, distance } : closest;
  }, { vent: VENTS[0], distance: Number.POSITIVE_INFINITY }).vent;
}

function enterVent(state, actorId) {
  assertFree(state);
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  if (actor.role !== "engineer" && actor.role !== "killer") throw new Error("Only the engineer or a killer can vent.");
  if (actor.inVent) throw new Error("You are already inside the vent network.");
  const vent = closestVent(actor);
  actor.inVent = true;
  actor.ventId = vent.id;
  actor.room = "Vent Network";
  return addEvent(state, `${actor.name} slipped into the ${vent.label}.`, "vent-enter", actor.id);
}

function travelVent(state, actorId, ventId) {
  assertFree(state);
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  if (!actor.inVent) throw new Error("Enter a vent before traveling through the network.");
  const vent = findVent(ventId);
  actor.ventId = vent.id;
  actor.x = vent.x;
  actor.y = vent.y;
  actor.room = "Vent Network";
  return addEvent(state, `${actor.name} moved from vent to vent.`, "vent-travel", actor.id);
}

function exitVent(state, actorId) {
  assertFree(state);
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  if (!actor.inVent) throw new Error("You are not inside the vent network.");
  const vent = findVent(actor.ventId);
  actor.inVent = false;
  actor.ventId = null;
  actor.x = clamp(vent.x + 4, 6, 94);
  actor.y = clamp(vent.y + 3, 8, 92);
  actor.room = vent.room;
  return addEvent(state, `${actor.name} came out of the ${vent.label}.`, "vent-exit", actor.id);
}

function move(state, actorId, action) {
  assertFree(state);
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  if (actor.inVent) throw new Error("Choose a vent or come out before walking around the ship.");
  const hasCoordinates = Number.isFinite(Number(action.x)) && Number.isFinite(Number(action.y));
  const hasDelta = Number.isFinite(Number(action.dx)) || Number.isFinite(Number(action.dy));
  if (hasCoordinates) {
    actor.x = clamp(Number(action.x), 6, 94);
    actor.y = clamp(Number(action.y), 8, 92);
    actor.room = roomForPosition(actor.x, actor.y);
  } else if (hasDelta) {
    actor.x = clamp(actor.x + Number(action.dx || 0), 6, 94);
    actor.y = clamp(actor.y + Number(action.dy || 0), 8, 92);
    actor.room = roomForPosition(actor.x, actor.y);
  } else if (ROOMS.includes(action.room)) {
    const roomCenters = {
      Bridge: [20, 20],
      Medbay: [80, 20],
      Cafeteria: [50, 50],
      Reactor: [20, 80],
      "Engine Room": [80, 80],
      Corridors: [50, 28],
    };
    [actor.x, actor.y] = roomCenters[action.room];
    actor.room = action.room;
  } else {
    throw new Error("Choose a room or use the movement controls.");
  }
  return addEvent(state, `${actor.name} moved through the ${actor.room}.`, "move", actor.id);
}

function ghostPing(state, actorId) {
  const actor = findPlayer(state, actorId);
  if (!actor.ghost) throw new Error("Only ghosts can send a spectral ping.");
  return addEvent(state, `${actor.name} sent a spectral ping from beyond the airlock.`, "ghost", actor.id);
}

function callMeeting(state, actorId, reason, bodyId = null) {
  assertPlaying(state);
  if (state.meeting) throw new Error("A meeting is already happening.");
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  if (actor.inVent) throw new Error("Come out of the vent before calling a meeting.");

  let body = null;
  if (reason === "report") {
    body = findPlayer(state, bodyId);
    if (!body.ghost) throw new Error("You can only report a ghost as a dead body.");
    if (state.reportedBodyIds.includes(body.id)) throw new Error("That body has already been reported.");
    state.reportedBodyIds.push(body.id);
  }

  state.meeting = {
    reason,
    bodyId: body?.id || null,
    calledBy: actor.id,
    votes: {},
    eligiblePlayerIds: livingPlayers(state).map((player) => player.id),
  };
  return addEvent(
    state,
    reason === "report"
      ? `${actor.name} reported a body. Meeting called.`
      : `${actor.name} pressed the emergency button. Meeting called.`,
    "meeting",
    actor.id,
    body?.id || null
  );
}

function resolveMeeting(state) {
  if (!state.meeting) throw new Error("There is no meeting to resolve.");
  const meeting = state.meeting;
  const counts = {};
  Object.values(meeting.votes).forEach((choice) => { counts[choice] = (counts[choice] || 0) + 1; });
  const maxVotes = Math.max(0, ...Object.values(counts));
  const winners = Object.entries(counts).filter(([, count]) => count === maxVotes).map(([choice]) => choice);
  let ejectedId = null;

  if (winners.length === 1 && winners[0] !== "skip") {
    const target = findPlayer(state, winners[0]);
    target.alive = false;
    target.ghost = true;
    target.inVent = false;
    target.ventId = null;
    ejectedId = target.id;
    addEvent(state, `${target.name} was voted out of the ship.`, "vote-result", null, target.id);
  } else {
    addEvent(state, winners.length > 1 ? "The vote tied, so nobody was ejected." : "The crew skipped the vote.", "vote-result");
  }

  state.lastMeeting = {
    reason: meeting.reason,
    votes: counts,
    ejectedId,
  };
  state.meeting = null;
  evaluateWinner(state);
  return state.events[0];
}

function castVote(state, actorId, choice) {
  assertPlaying(state);
  if (!state.meeting) throw new Error("Call a meeting before voting.");
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  if (!state.meeting.eligiblePlayerIds.includes(actor.id)) throw new Error("You cannot vote in this meeting.");
  if (choice !== "skip") {
    const target = findPlayer(state, choice);
    if (!target.alive || target.ghost) throw new Error("You can only vote for a living player.");
  }

  state.meeting.votes[actor.id] = choice;
  addEvent(state, `${actor.name} cast a vote.`, "vote", actor.id, choice === "skip" ? null : choice);
  const everyoneVoted = state.meeting.eligiblePlayerIds.every((id) => state.meeting.votes[id]);
  if (everyoneVoted) return resolveMeeting(state);
  return state.events[0];
}

function applyAction(state, action) {
  switch (action.type) {
    case "task": return completeTask(state, action.actorId);
    case "eliminate": return eliminate(state, action.actorId, action.targetId);
    case "eject": return eject(state, action.actorId, action.targetId);
    case "revive": return revive(state, action.actorId, action.targetId);
    case "vent":
    case "vent-enter": return enterVent(state, action.actorId);
    case "vent-travel": return travelVent(state, action.actorId, action.ventId);
    case "vent-exit": return exitVent(state, action.actorId);
    case "move": return move(state, action.actorId, action);
    case "ghost": return ghostPing(state, action.actorId);
    case "report": return callMeeting(state, action.actorId, "report", action.bodyId);
    case "emergency": return callMeeting(state, action.actorId, "emergency");
    case "vote": return castVote(state, action.actorId, action.choice);
    case "resolve-meeting": return resolveMeeting(state);
    default: throw new Error("That ship action is not available.");
  }
}

function getRules() {
  return {
    goal: "Learn to play nice, notice what others do, and stay a little tricky.",
    playerCount: 20,
    win: [
      "Innocents win when every innocent finishes every task.",
      "Killers win when living killers match or outnumber living non-killers.",
    ],
    roles: Object.entries(ROLES).map(([id, role]) => ({ id, ...role })),
    rooms: ROOMS,
    vents: VENTS,
  };
}

function getTaskSummary(state) {
  return state.players.map((player) => ({
    name: player.name,
    role: ROLES[player.role].label,
    room: player.room,
    tasks: player.tasks.map((task, index) => ({ name: task, done: player.completedTaskIds.includes(index) })),
  }));
}

module.exports = { ROLES, ROOMS, VENTS, createInitialState, cloneState, cloneStateForViewer, applyAction, evaluateWinner, getRules, getTaskSummary, taskIsComplete };

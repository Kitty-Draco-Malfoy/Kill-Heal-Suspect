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
    label: "Killer",
    color: "#c084fc",
    rule: "Eliminate players until killers match or outnumber everyone else.",
  },
});

const ROOMS = Object.freeze([
  "Bridge",
  "Medbay",
  "Cafeteria",
  "Reactor",
  "Engine Room",
]);

const PLAYER_BLUEPRINTS = [
  { id: "riley", name: "Riley", role: "police", room: "Bridge", tasks: ["Check the cameras", "Log the ship report"] },
  { id: "maya", name: "Maya", role: "healer", room: "Medbay", tasks: ["Sort the med kits", "Calibrate the scanner"] },
  { id: "quinn", name: "Quinn", role: "engineer", room: "Engine Room", tasks: ["Tune the engine", "Patch a power line"] },
  { id: "nova", name: "Nova", role: "innocent", room: "Cafeteria", tasks: ["Restock the snacks", "Upload the star map"] },
  { id: "jax", name: "Jax", role: "killer", room: "Reactor", tasks: ["Inspect the reactor", "Align the fuel cells"] },
];

let nextEventId = 1;

function makeEvent(text, type, actorId = null, targetId = null) {
  return { id: nextEventId++, type, text, actorId, targetId, at: new Date().toISOString() };
}

function createInitialState() {
  nextEventId = 1;
  const players = PLAYER_BLUEPRINTS.map((blueprint) => ({
    ...blueprint,
    color: ROLES[blueprint.role].color,
    alive: true,
    ghost: false,
    completedTaskIds: [],
  }));

  return {
    round: 1,
    status: "playing",
    winner: null,
    healerUsed: false,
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

function findPlayer(state, playerId) {
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new Error("That player is not on the ship.");
  return player;
}

function assertPlaying(state) {
  if (state.status !== "playing") throw new Error("The round is over. Reset the ship to play again.");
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
  assertPlaying(state);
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
  assertPlaying(state);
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
  assertPlaying(state);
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
  assertPlaying(state);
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

function vent(state, actorId) {
  assertPlaying(state);
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  if (actor.role !== "engineer") throw new Error("Only the engineer can vent.");
  actor.room = "Engine Room";
  return addEvent(state, `${actor.name} used the vent and popped out in the Engine Room.`, "vent", actor.id);
}

function move(state, actorId, room) {
  assertPlaying(state);
  const actor = findPlayer(state, actorId);
  assertLiving(actor);
  if (!ROOMS.includes(room)) throw new Error("That room is not on the ship.");
  actor.room = room;
  return addEvent(state, `${actor.name} moved to ${room}.`, "move", actor.id);
}

function ghostPing(state, actorId) {
  const actor = findPlayer(state, actorId);
  if (!actor.ghost) throw new Error("Only ghosts can send a spectral ping.");
  return addEvent(state, `${actor.name} sent a spectral ping from beyond the airlock.`, "ghost", actor.id);
}

function applyAction(state, action) {
  switch (action.type) {
    case "task": return completeTask(state, action.actorId);
    case "eliminate": return eliminate(state, action.actorId, action.targetId);
    case "eject": return eject(state, action.actorId, action.targetId);
    case "revive": return revive(state, action.actorId, action.targetId);
    case "vent": return vent(state, action.actorId);
    case "move": return move(state, action.actorId, action.room);
    case "ghost": return ghostPing(state, action.actorId);
    default: throw new Error("That ship action is not available.");
  }
}

function getRules() {
  return {
    goal: "Learn to play nice, notice what others do, and stay a little tricky.",
    win: [
      "Innocents win when every innocent finishes every task.",
      "Killers win when living killers match or outnumber living non-killers.",
    ],
    roles: Object.entries(ROLES).map(([id, role]) => ({ id, ...role })),
    rooms: ROOMS,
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

module.exports = { ROLES, ROOMS, createInitialState, cloneState, applyAction, evaluateWinner, getRules, getTaskSummary, taskIsComplete };

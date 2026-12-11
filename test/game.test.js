const test = require("node:test");
const assert = require("node:assert/strict");
const { advanceNpcBehavior, applyAction, cloneStateForViewer, createInitialState, ROLES, taskIsComplete } = require("../server/gameEngine");

function finishInnocentTasks(state) {
  state.players.filter((player) => player.role === "innocent").forEach((player) => {
    player.tasks.forEach((task) => {
      applyAction(state, { type: "move", actorId: player.id, room: task.room });
      applyAction(state, { type: "start-task", actorId: player.id });
      for (let step = 0; step < task.steps; step += 1) applyAction(state, { type: "task-interact", actorId: player.id, interaction: task.kind });
    });
  });
}

test("every role has a different color", () => {
  const colors = Object.values(ROLES).map((role) => role.color);
  assert.equal(new Set(colors).size, colors.length);
});

test("innocents win when every innocent finishes every task", () => {
  const state = createInitialState();
  finishInnocentTasks(state);
  assert.equal(taskIsComplete(state.players.find((player) => player.id === "nova")), true);
  assert.equal(state.winner, "innocents");
});

test("tasks require the right room and multiple interactions", () => {
  const state = createInitialState(); const player = state.players.find((candidate) => candidate.id === "nova"); const task = player.tasks[0];
  assert.throws(() => applyAction(state, { type: "start-task", actorId: player.id }), /Go to/);
  applyAction(state, { type: "move", actorId: player.id, room: task.room });
  applyAction(state, { type: "start-task", actorId: player.id });
  applyAction(state, { type: "task-interact", actorId: player.id, interaction: task.kind });
  assert.equal(player.completedTaskIds.includes(task.id), false);
  for (let step = 1; step < task.steps; step += 1) applyAction(state, { type: "task-interact", actorId: player.id, interaction: task.kind });
  assert.equal(player.completedTaskIds.includes(task.id), true);
});

test("the healer can revive exactly one ghost", () => {
  const state = createInitialState();
  applyAction(state, { type: "eliminate", actorId: "jax", targetId: "nova" });
  applyAction(state, { type: "revive", actorId: "maya", targetId: "nova" });
  assert.equal(state.players.find((player) => player.id === "nova").alive, true);
  assert.throws(() => applyAction(state, { type: "revive", actorId: "maya", targetId: "nova" }), /already used/);
});

test("the engineer vents to the engine room", () => {
  const state = createInitialState();
  applyAction(state, { type: "vent", actorId: "quinn" });
  assert.equal(state.players.find((player) => player.id === "quinn").room, "Vent Network");
  assert.equal(state.players.find((player) => player.id === "quinn").inVent, true);
});

test("police safely ejects a killer", () => {
  const state = createInitialState();
  applyAction(state, { type: "eject", actorId: "riley", targetId: "jax" });
  assert.equal(state.players.find((player) => player.id === "jax").ghost, true);
  assert.equal(state.players.find((player) => player.id === "riley").alive, true);
  assert.equal(state.winner, null);
  applyAction(state, { type: "eject", actorId: "riley", targetId: "skye" });
  assert.equal(state.winner, "innocents");
});

test("police is ejected with an innocent suspect", () => {
  const state = createInitialState();
  applyAction(state, { type: "eject", actorId: "riley", targetId: "nova" });
  assert.equal(state.players.find((player) => player.id === "riley").ghost, true);
  assert.equal(state.players.find((player) => player.id === "nova").ghost, true);
});

test("killers win when they match the living non-killers", () => {
  const state = createInitialState();
  const targets = state.players.filter((player) => player.role !== "killer").slice(0, 16);
  targets.forEach((target) => applyAction(state, { type: "eliminate", actorId: "jax", targetId: target.id }));
  assert.equal(state.winner, "killers");
});

test("players accelerate through physics and killers can vent", () => {
  const state = createInitialState();
  const beforeX = state.players.find((player) => player.id === "nova").x;
  applyAction(state, { type: "move", actorId: "nova", inputX: 1, inputY: 0, dtMs: 100 });
  assert.ok(state.players.find((player) => player.id === "nova").x > beforeX);
  assert.ok(state.players.find((player) => player.id === "nova").x - beforeX < 2);
  assert.ok(state.players.find((player) => player.id === "nova").vx > 0);
  applyAction(state, { type: "vent", actorId: "jax" });
  applyAction(state, { type: "vent-travel", actorId: "jax", ventId: "medbay" });
  applyAction(state, { type: "vent-exit", actorId: "jax" });
  assert.equal(state.players.find((player) => player.id === "jax").room, "Medbay");
  assert.equal(state.players.find((player) => player.id === "jax").inVent, false);
});

test("NPCs follow corridor waypoints toward their task rooms", () => {
  const state = createInitialState();
  const npc = state.players.find((player) => player.id === "ash");
  const before = { x: npc.x, y: npc.y };
  for (let step = 0; step < 8; step += 1) advanceNpcBehavior(state, "nova", 0.25);
  assert.ok(npc.x > before.x);
  assert.ok(Math.abs(npc.y - before.y) < 8);
  assert.ok(npc.vx > 0 || npc.vy !== 0);
});

test("meetings accept reports and the most votes eject one player", () => {
  const state = createInitialState();
  applyAction(state, { type: "eliminate", actorId: "jax", targetId: "nova" });
  applyAction(state, { type: "move", actorId: "riley", room: "Cafeteria" });
  applyAction(state, { type: "report", actorId: "riley", bodyId: "nova" });
  applyAction(state, { type: "vote", actorId: "riley", choice: "jax" });
  applyAction(state, { type: "vote", actorId: "maya", choice: "jax" });
  applyAction(state, { type: "vote", actorId: "quinn", choice: "skip" });
  applyAction(state, { type: "resolve-meeting", actorId: "riley" });
  assert.equal(state.meeting, null);
  assert.equal(state.players.find((player) => player.id === "jax").ghost, true);
  assert.ok(state.lastMeeting.votes.jax >= 2);
});

test("roles are private to the viewer", () => {
  const state = createInitialState();
  const viewerState = cloneStateForViewer(state, "nova");
  assert.equal(viewerState.players.find((player) => player.id === "nova").role, "innocent");
  assert.equal(viewerState.players.find((player) => player.id === "jax").role, null);
});

test("the viewer only receives their location and nearby activity", () => {
  const state = createInitialState();
  const viewerState = cloneStateForViewer(state, "nova");
  const viewer = viewerState.players.find((player) => player.id === "nova");
  const farPlayer = viewerState.players.find((player) => player.id === "riley");
  assert.equal(Number.isFinite(viewer.x), true);
  assert.equal(viewer.room, "Cafeteria");
  assert.equal(farPlayer.x, null);
  assert.equal(farPlayer.y, null);
  assert.equal(farPlayer.room, null);
  assert.equal(farPlayer.nearby, false);
});

test("killers can trigger sabotage and the crew can repair it", () => {
  const state = createInitialState();
  applyAction(state, { type: "sabotage", actorId: "jax" });
  assert.equal(state.sabotage.room, "Reactor");
  assert.throws(() => applyAction(state, { type: "repair", actorId: "nova" }), /Go to Reactor/);
  applyAction(state, { type: "move", actorId: "nova", room: "Reactor" });
  applyAction(state, { type: "repair", actorId: "nova" });
  assert.equal(state.sabotage, null);
});

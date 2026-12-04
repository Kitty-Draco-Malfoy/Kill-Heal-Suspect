const test = require("node:test");
const assert = require("node:assert/strict");
const { applyAction, createInitialState, ROLES, taskIsComplete } = require("../server/gameEngine");

function finishInnocentTasks(state) {
  applyAction(state, { type: "task", actorId: "nova" });
  applyAction(state, { type: "task", actorId: "nova" });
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
  assert.equal(state.players.find((player) => player.id === "quinn").room, "Engine Room");
});

test("police safely ejects a killer", () => {
  const state = createInitialState();
  applyAction(state, { type: "eject", actorId: "riley", targetId: "jax" });
  assert.equal(state.players.find((player) => player.id === "jax").ghost, true);
  assert.equal(state.players.find((player) => player.id === "riley").alive, true);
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
  applyAction(state, { type: "eliminate", actorId: "jax", targetId: "riley" });
  applyAction(state, { type: "eliminate", actorId: "jax", targetId: "maya" });
  applyAction(state, { type: "eliminate", actorId: "jax", targetId: "quinn" });
  assert.equal(state.winner, "killers");
});

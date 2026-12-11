const test = require("node:test");
const assert = require("node:assert/strict");
const { shouldUseAI } = require("../server/broadcaster");

test("routine events use the local broadcaster", () => {
  for (const type of ["move", "task", "task-progress", "vent-enter", "vent-travel", "vent-exit", "ghost"]) {
    assert.equal(shouldUseAI({ event: { type } }), false, type);
  }
});

test("important events use the AI broadcaster", () => {
  for (const type of ["sabotage", "repair", "eliminate", "eject", "revive", "meeting", "vote-result", "win"]) {
    assert.equal(shouldUseAI({ event: { type } }), true, type);
  }
});

test("built-in commands stay local while custom questions can use AI", () => {
  for (const command of ["rules", "tasks", "events", "win"]) assert.equal(shouldUseAI({ command }), false, command);
  assert.equal(shouldUseAI({ command: "What should I watch for?" }), true);
});

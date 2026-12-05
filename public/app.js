const state = { game: null, rules: null, selectedPlayerId: "nova" };
let busy = false;

const elements = {
  playerTokens: document.querySelector("#playerTokens"),
  roster: document.querySelector("#roster"),
  selectedPlayer: document.querySelector("#selectedPlayer"),
  actionControls: document.querySelector("#actionControls"),
  eventFeed: document.querySelector("#eventFeed"),
  broadcastMessage: document.querySelector("#broadcastMessage"),
  broadcastSource: document.querySelector("#broadcastSource"),
  broadcastError: document.querySelector("#broadcastError"),
  winnerBanner: document.querySelector("#winnerBanner"),
  roundStatus: document.querySelector("#roundStatus"),
  roleLegend: document.querySelector("#roleLegend"),
};

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "The ship could not complete that request.");
  return body;
}

function selectedPlayer() {
  return state.game.players.find((player) => player.id === state.selectedPlayerId) || state.game.players[0];
}

function setSelectedPlayer(playerId) {
  state.selectedPlayerId = playerId;
  render();
}

function roomOffset(player, indexInRoom) {
  const base = { left: Number(player.x) || 50, top: Number(player.y) || 50 };
  const offsets = [{ x: 0, y: 0 }, { x: -5, y: 6 }, { x: 5, y: 6 }, { x: 0, y: -7 }, { x: 0, y: 8 }];
  const offset = offsets[indexInRoom % offsets.length];
  return { left: base.left + offset.x, top: base.top + offset.y };
}

function renderMap() {
  const counts = {};
  elements.playerTokens.innerHTML = "";
  state.game.players.forEach((player) => {
    const indexInRoom = counts[player.room] || 0;
    counts[player.room] = indexInRoom + 1;
    const position = roomOffset(player, indexInRoom);
    const token = document.createElement("button");
    token.type = "button";
    token.className = `player-token${player.ghost ? " ghost" : ""}${player.id === state.selectedPlayerId ? " selected" : ""}`;
    token.style.setProperty("--player-color", player.color);
    token.style.left = `${position.left}%`;
    token.style.top = `${position.top}%`;
    token.innerHTML = `<span class="crewmate" aria-hidden="true"><span class="crewmate-backpack"></span><span class="crewmate-body"><span class="crewmate-visor"></span><span class="crewmate-leg leg-left"></span><span class="crewmate-leg leg-right"></span></span></span><span class="token-name">${player.name}</span>`;
    token.setAttribute("aria-label", `${player.name}, ${player.role}, ${player.ghost ? "ghost" : "alive"}`);
    token.addEventListener("click", () => setSelectedPlayer(player.id));
    elements.playerTokens.append(token);
  });
}

function renderRoster() {
  elements.roster.innerHTML = "";
  state.game.players.forEach((player) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `roster-card${player.id === state.selectedPlayerId ? " selected" : ""}`;
    card.style.setProperty("--player-color", player.color);
    card.innerHTML = `<span class="roster-top"><span class="color-dot"></span><span class="roster-name">${player.name}</span></span><span class="roster-role">${capitalize(player.role)}</span><span class="roster-status">${player.ghost ? "Ghost" : player.room}</span>`;
    card.addEventListener("click", () => setSelectedPlayer(player.id));
    elements.roster.append(card);
  });
}

function renderSelectedPlayer() {
  const player = selectedPlayer();
  const taskList = player.tasks.map((task, index) => `<span class="task-item${player.completedTaskIds.includes(index) ? " done" : ""}">${player.completedTaskIds.includes(index) ? "✓" : "○"} ${task}</span>`).join("");
  elements.selectedPlayer.innerHTML = `<div class="selected-head"><div class="selected-avatar" style="--player-color:${player.color}">${player.name[0]}</div><div><div class="selected-name">${player.name}</div><div class="selected-meta">${player.ghost ? "Ghost" : `${player.room} • ${player.alive ? "Alive" : "Out"}`}</div></div></div><span class="role-chip" style="--player-color:${player.color}">${capitalize(player.role)}</span><p class="role-rule">${state.rules.roles.find((role) => role.id === player.role).rule}</p><div class="task-progress"><strong>${player.completedTaskIds.length}/${player.tasks.length} tasks</strong><div class="task-list">${taskList}</div></div>`;
  renderActionControls(player);
}

function livingTargets(actor) {
  return state.game.players.filter((candidate) => candidate.alive && !candidate.ghost && candidate.id !== actor.id);
}

function targetControl(label, targets, action) {
  const wrapper = document.createElement("div");
  wrapper.className = "action-row";
  const options = targets.length ? targets.map((target) => `<option value="${target.id}">${target.name} • ${capitalize(target.role)}</option>`).join("") : `<option value="">No available target</option>`;
  wrapper.innerHTML = `<label class="control-label">${label}<select class="select-input" data-target-select ${targets.length ? "" : "disabled"}>${options}</select></label><button class="button" data-action="${action}" type="button" ${targets.length ? "" : "disabled"}>${capitalize(action)}</button>`;
  return wrapper;
}

function renderActionControls(player) {
  elements.actionControls.innerHTML = "";
  if (state.game.status !== "playing") {
    elements.actionControls.innerHTML = `<p class="role-rule">The round is over. Reset the ship to try another story.</p>`;
    return;
  }
  if (player.ghost) {
    elements.actionControls.innerHTML = `<button class="button button-primary" data-action="ghost" type="button">Send spectral ping</button>`;
    bindActionButtons();
    return;
  }

  const taskButton = document.createElement("button");
  taskButton.className = "button button-primary";
  taskButton.type = "button";
  taskButton.dataset.action = "task";
  taskButton.textContent = player.completedTaskIds.length >= player.tasks.length ? "All tasks done" : "Finish next task";
  taskButton.disabled = player.completedTaskIds.length >= player.tasks.length;
  elements.actionControls.append(taskButton);

  if (player.role === "engineer" || player.role === "killer") elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button" data-action="vent" type="button">Use vent</button>`);
  if (player.role === "killer") elements.actionControls.append(targetControl("Choose someone to eliminate", livingTargets(player), "eliminate"));
  if (player.role === "police") elements.actionControls.append(targetControl("Choose a suspect to eject", livingTargets(player), "eject"));
  if (player.role === "healer") {
    const ghosts = state.game.players.filter((candidate) => candidate.ghost);
    const control = targetControl("Choose a ghost to revive", ghosts, "revive");
    if (state.game.healerUsed) control.querySelector("button").disabled = true;
    elements.actionControls.append(control);
  }

  const movement = document.createElement("div");
  movement.className = "movement-panel";
  movement.innerHTML = `<div class="movement-label">Move with arrow keys or these buttons</div><div class="direction-pad"><span></span><button class="button direction-button" data-move-dx="0" data-move-dy="-5" type="button" aria-label="Move up">▲</button><span></span><button class="button direction-button" data-move-dx="-5" data-move-dy="0" type="button" aria-label="Move left">◀</button><button class="button direction-button" data-move-dx="0" data-move-dy="5" type="button" aria-label="Move down">▼</button><button class="button direction-button" data-move-dx="5" data-move-dy="0" type="button" aria-label="Move right">▶</button></div>`;
  elements.actionControls.append(movement);

  const moveRow = document.createElement("div");
  moveRow.className = "action-row";
  moveRow.innerHTML = `<label class="control-label">Jump to room<select class="select-input" data-room-select>${state.rules.rooms.map((room) => `<option>${room}</option>`).join("")}</select></label><button class="button" data-action="move" type="button">Go</button>`;
  moveRow.querySelector("select").value = player.room;
  elements.actionControls.append(moveRow);
  bindActionButtons();
}

function bindActionButtons() {
  elements.actionControls.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const row = button.closest(".action-row");
      sendAction({ type: button.dataset.action, actorId: selectedPlayer().id, targetId: row?.querySelector("[data-target-select]")?.value, room: row?.querySelector("[data-room-select]")?.value });
    });
  });
  elements.actionControls.querySelectorAll("[data-move-dx]").forEach((button) => {
    button.addEventListener("click", () => sendAction({ type: "move", actorId: selectedPlayer().id, dx: Number(button.dataset.moveDx), dy: Number(button.dataset.moveDy) }));
  });
}

async function sendAction(action) {
  if (busy) return;
  setBusy(true);
  try {
    const body = await requestJson("/api/game/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
    state.game = body.state;
    render();
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
  }
}

async function runCommand(command) {
  if (busy) return;
  setBusy(true);
  try {
    const body = await requestJson("/api/ai/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command }) });
    state.game = body.state;
    render();
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
  }
}

async function resetGame() {
  if (busy) return;
  setBusy(true);
  try {
    const body = await requestJson("/api/game/reset", { method: "POST" });
    state.game = body.state;
    state.selectedPlayerId = "nova";
    render();
  } catch (error) {
    showError(error.message);
  } finally {
    setBusy(false);
  }
}

function renderEvents() {
  elements.eventFeed.innerHTML = state.game.events.slice(0, 9).map((event) => `<div class="event-item">${event.text}<span class="event-time">${formatTime(event.at)}</span></div>`).join("");
}

function renderBroadcast() {
  const latest = state.game.broadcasts[state.game.broadcasts.length - 1];
  elements.broadcastMessage.textContent = latest?.message || "Ship AI is waiting for an event.";
  elements.broadcastSource.textContent = latest?.source || "Local";
  elements.broadcastError.textContent = latest?.errorMessage ? `AI note: ${latest.errorMessage}` : "";
}

function renderHeader() {
  elements.roundStatus.textContent = state.game.winner ? `${capitalize(state.game.winner)} win` : "Round in progress";
  elements.winnerBanner.textContent = state.game.winner ? `${capitalize(state.game.winner)} win this round!` : "";
}

function renderLegend() {
  elements.roleLegend.innerHTML = state.rules.roles.map((role) => `<div class="legend-item"><span class="legend-name" style="--role-color:${role.color}">${role.label}</span><span class="legend-rule">${role.rule}</span></div>`).join("");
}

function render() {
  renderMap();
  renderRoster();
  renderSelectedPlayer();
  renderEvents();
  renderBroadcast();
  renderHeader();
  renderLegend();
}

function setBusy(value) {
  busy = value;
  document.querySelectorAll("button").forEach((button) => { if (value) button.disabled = true; });
  if (!value && state.game) render();
}

function showError(message) {
  elements.broadcastError.textContent = message;
}

function capitalize(value) {
  return value ? value[0].toUpperCase() + value.slice(1) : "";
}

function formatTime(value) {
  return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

document.querySelector("#resetButton").addEventListener("click", resetGame);
document.querySelectorAll("[data-command]").forEach((button) => button.addEventListener("click", () => runCommand(button.dataset.command)));
document.querySelector("#commandForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.querySelector("#commandInput");
  runCommand(input.value);
  input.value = "";
});

window.addEventListener("keydown", (event) => {
  if (busy || !state.game || ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
  const moves = {
    ArrowUp: [0, -5],
    w: [0, -5],
    ArrowDown: [0, 5],
    s: [0, 5],
    ArrowLeft: [-5, 0],
    a: [-5, 0],
    ArrowRight: [5, 0],
    d: [5, 0],
  };
  const move = moves[event.key];
  if (!move) return;
  event.preventDefault();
  sendAction({ type: "move", actorId: selectedPlayer().id, dx: move[0], dy: move[1] });
});

(async function start() {
  try {
    const [game, rules] = await Promise.all([requestJson("/api/game"), requestJson("/api/rules")]);
    state.game = game;
    state.rules = rules;
    render();
  } catch (error) {
    showError(error.message);
  }
})();

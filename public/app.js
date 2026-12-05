const state = { game: null, rules: null, selectedPlayerId: "nova", mapView: { zoom: 2.25, panX: 0, panY: 0 } };
let busy = false;

const elements = {
  shipBoard: document.querySelector("#shipBoard"),
  mapWorld: document.querySelector("#mapWorld"),
  activePlayerSelect: document.querySelector("#activePlayerSelect"),
  mapPlayerStatus: document.querySelector("#mapPlayerStatus"),
  mapTaskStatus: document.querySelector("#mapTaskStatus"),
  mapTaskFill: document.querySelector("#mapTaskFill"),
  mapTaskProgress: document.querySelector(".map-task-progress"),
  sabotageAlert: document.querySelector("#sabotageAlert"),
  mapTaskButton: document.querySelector("#mapTaskButton"),
  mapEmergencyButton: document.querySelector("#mapEmergencyButton"),
  playerTokens: document.querySelector("#playerTokens"),
  roster: document.querySelector("#roster"),
  selectedPlayer: document.querySelector("#selectedPlayer"),
  actionControls: document.querySelector("#actionControls"),
  eventFeed: document.querySelector("#eventFeed"),
  broadcastMessage: document.querySelector("#broadcastMessage"),
  broadcastSource: document.querySelector("#broadcastSource"),
  broadcastError: document.querySelector("#broadcastError"),
  meetingPanel: document.querySelector("#meetingPanel"),
  meetingCount: document.querySelector("#meetingCount"),
  meetingReason: document.querySelector("#meetingReason"),
  meetingControls: document.querySelector("#meetingControls"),
  meetingTally: document.querySelector("#meetingTally"),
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

async function setSelectedPlayer(playerId) {
  state.selectedPlayerId = playerId;
  try {
    state.game = await requestJson(`/api/game?viewerId=${encodeURIComponent(playerId)}`);
    render();
  } catch (error) {
    showError(error.message);
  }
}

function roomOffset(player, indexInRoom) {
  const base = { left: Number(player.x) || 50, top: Number(player.y) || 50 };
  const offsets = [{ x: 0, y: 0 }, { x: -5, y: 6 }, { x: 5, y: 6 }, { x: 0, y: -7 }, { x: 0, y: 8 }];
  const offset = offsets[indexInRoom % offsets.length];
  return { left: base.left + offset.x, top: base.top + offset.y };
}

function renderMap() {
  elements.playerTokens.innerHTML = "";
  const player = selectedPlayer();
  const visiblePlayers = state.game.players.filter((candidate) => candidate.id === player.id || (Number.isFinite(candidate.x) && Number.isFinite(candidate.y) && candidate.nearby));
  const counts = {};
  visiblePlayers.forEach((candidate) => {
    const indexInRoom = counts[candidate.room] || 0;
    counts[candidate.room] = indexInRoom + 1;
    const position = roomOffset(candidate, indexInRoom);
    const token = document.createElement("button");
    token.type = "button";
    token.className = `player-token${candidate.ghost ? " ghost" : ""}${candidate.inVent ? " in-vent" : ""}${candidate.id === state.selectedPlayerId ? " selected" : ""}`;
    token.style.setProperty("--player-color", candidate.color);
    token.style.left = `${position.left}%`;
    token.style.top = `${position.top}%`;
    token.innerHTML = `<span class="crewmate" aria-hidden="true"><span class="crewmate-backpack"></span><span class="crewmate-body"><span class="crewmate-visor"></span><span class="crewmate-leg leg-left"></span><span class="crewmate-leg leg-right"></span></span></span><span class="token-name">${candidate.id === state.selectedPlayerId ? candidate.name : "Nearby"}</span>`;
    token.setAttribute("aria-label", `${candidate.id === state.selectedPlayerId ? candidate.name : "Nearby crewmate"}, ${candidate.ghost ? "ghost" : "alive"}`);
    token.addEventListener("click", () => setSelectedPlayer(candidate.id));
    elements.playerTokens.append(token);
  });

  const board = elements.shipBoard.getBoundingClientRect();
  const zoom = state.mapView.zoom;
  const focusX = (Number(player.x) || 50) / 100 * board.width * zoom;
  const focusY = (Number(player.y) || 50) / 100 * board.height * zoom;
  const maxPanX = board.width - board.width * zoom;
  const maxPanY = board.height - board.height * zoom;
  const panX = Math.min(0, Math.max(maxPanX, board.width / 2 - focusX));
  const panY = Math.min(0, Math.max(maxPanY, board.height / 2 - focusY));
  state.mapView.panX = panX;
  state.mapView.panY = panY;
  elements.mapWorld.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
}

function renderRoster() {
  elements.roster.innerHTML = "";
  state.game.players.forEach((player) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `roster-card${player.id === state.selectedPlayerId ? " selected" : ""}`;
    card.style.setProperty("--player-color", player.color);
    const status = player.id === state.selectedPlayerId ? (player.inVent ? "In vent network" : player.ghost ? "Ghost" : player.room) : player.ghost ? "Ghost" : player.nearby ? "Nearby" : "Location hidden";
    card.innerHTML = `<span class="roster-top"><span class="color-dot"></span><span class="roster-name">${player.name}</span></span><span class="roster-role">Crewmate</span><span class="roster-status">${status}</span>`;
    card.addEventListener("click", () => setSelectedPlayer(player.id));
    elements.roster.append(card);
  });
}

function renderActivePlayerSelect() {
  elements.activePlayerSelect.innerHTML = state.game.players.map((player) => `<option value="${player.id}">${player.name}</option>`).join("");
  elements.activePlayerSelect.value = state.selectedPlayerId;
}

function renderSelectedPlayer() {
  const player = selectedPlayer();
  const roleInfo = state.rules.roles.find((role) => role.id === player.role);
  const taskList = player.tasks.map((task, index) => `<span class="task-item${player.completedTaskIds.includes(index) ? " done" : ""}">${player.completedTaskIds.includes(index) ? "✓" : "○"} ${task}</span>`).join("");
  elements.selectedPlayer.innerHTML = `<div class="selected-head"><div class="selected-avatar" style="--player-color:${player.color}">${player.name[0]}</div><div><div class="selected-name">${player.name}</div><div class="selected-meta">${player.inVent ? "Inside vent network" : player.ghost ? "Ghost" : `${player.room} • ${player.alive ? "Alive" : "Out"}`}</div></div></div><span class="role-chip" style="--player-color:${player.color}">${roleInfo?.label || "Private role"}</span><p class="role-rule">${roleInfo?.rule || "Only the player controlling this view can see this role."}</p><div class="task-progress"><strong>${player.completedTaskIds.length}/${player.tasks.length} tasks</strong><div class="task-list">${taskList}</div></div>`;
  renderActionControls(player);
}

function livingTargets(actor) {
  return state.game.players.filter((candidate) => candidate.alive && !candidate.ghost && candidate.id !== actor.id);
}

function targetControl(label, targets, action) {
  const wrapper = document.createElement("div");
  wrapper.className = "action-row";
  const options = targets.length ? targets.map((target) => `<option value="${target.id}">${target.name}</option>`).join("") : `<option value="">No available target</option>`;
  wrapper.innerHTML = `<label class="control-label">${label}<select class="select-input" data-target-select ${targets.length ? "" : "disabled"}>${options}</select></label><button class="button" data-action="${action}" type="button" ${targets.length ? "" : "disabled"}>${capitalize(action)}</button>`;
  return wrapper;
}

function renderActionControls(player) {
  elements.actionControls.innerHTML = "";
  if (state.game.status !== "playing") {
    elements.actionControls.innerHTML = `<p class="role-rule">The round is over. Reset the ship to try another story.</p>`;
    return;
  }
  if (state.game.meeting) {
    elements.actionControls.innerHTML = `<p class="role-rule">A meeting is active. Cast your vote in the meeting panel above.</p>`;
    return;
  }
  if (player.ghost) {
    elements.actionControls.innerHTML = `<button class="button button-primary" data-action="ghost" type="button">Send spectral ping</button>`;
    bindActionButtons();
    return;
  }

  if (player.inVent) {
    const ventChoices = state.rules.vents.filter((vent) => vent.id !== player.ventId).map((vent) => `<option value="${vent.id}">${vent.label}</option>`).join("");
    elements.actionControls.innerHTML = `<div class="vent-status">You are hidden in the vent network.</div><div class="action-row"><label class="control-label">Travel to<select class="select-input" data-vent-select>${ventChoices}</select></label><button class="button" data-action="vent-travel" type="button">Travel</button></div><button class="button button-primary" data-action="vent-exit" type="button">Come out here</button>`;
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

  if (player.role === "engineer" || player.role === "killer") elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button" data-action="vent-enter" type="button">Enter vent network</button>`);
  if (player.role === "killer") {
    elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button sabotage-button" data-action="sabotage" type="button" ${state.game.sabotage ? "disabled" : ""}>${state.game.sabotage ? "Ship problem active" : "Trigger reactor sabotage"}</button>`);
  } else if (state.game.sabotage) {
    const canRepair = player.room === state.game.sabotage.room;
    elements.actionControls.insertAdjacentHTML("beforeend", canRepair
      ? `<button class="button repair-button" data-action="repair" type="button">Repair reactor power</button>`
      : `<p class="sabotage-note">A ship problem is active. Go to ${state.game.sabotage.room} to repair it.</p>`);
  }
  if (player.role === "killer") elements.actionControls.append(targetControl("Choose someone to eliminate", livingTargets(player), "eliminate"));
  if (player.role === "police") elements.actionControls.append(targetControl("Choose a suspect to eject", livingTargets(player), "eject"));
  if (player.role === "healer") {
    const ghosts = state.game.players.filter((candidate) => candidate.ghost);
    const control = targetControl("Choose a ghost to revive", ghosts, "revive");
    if (state.game.healerUsed) control.querySelector("button").disabled = true;
    elements.actionControls.append(control);
  }

  const bodies = state.game.players.filter((candidate) => candidate.ghost && !state.game.reportedBodyIds.includes(candidate.id));
  if (bodies.length) elements.actionControls.append(targetControl("Report a dead body", bodies, "report"));
  elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button emergency-button" data-action="emergency" type="button">Press emergency button</button>`);

  const movement = document.createElement("div");
  movement.className = "movement-panel";
  movement.innerHTML = `<div class="movement-label">Move with arrow keys or these buttons</div><div class="direction-pad"><span></span><button class="button direction-button" data-move-dx="0" data-move-dy="-5" type="button" aria-label="Move up">▲</button><span></span><button class="button direction-button" data-move-dx="-5" data-move-dy="0" type="button" aria-label="Move left">◀</button><button class="button direction-button" data-move-dx="0" data-move-dy="5" type="button" aria-label="Move down">▼</button><button class="button direction-button" data-move-dx="5" data-move-dy="0" type="button" aria-label="Move right">▶</button></div>`;
  elements.actionControls.append(movement);

  bindActionButtons();
}

function bindActionButtons() {
  elements.actionControls.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const row = button.closest(".action-row");
      sendAction({ type: button.dataset.action, actorId: selectedPlayer().id, targetId: row?.querySelector("[data-target-select]")?.value, bodyId: row?.querySelector("[data-target-select]")?.value, room: row?.querySelector("[data-room-select]")?.value, ventId: row?.querySelector("[data-vent-select]")?.value, viewerId: selectedPlayer().id });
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
    const body = await requestJson("/api/game/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...action, viewerId: action.viewerId || state.selectedPlayerId }) });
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
    const body = await requestJson("/api/ai/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, viewerId: state.selectedPlayerId }) });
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
    const body = await requestJson(`/api/game/reset?viewerId=${encodeURIComponent(state.selectedPlayerId)}`, { method: "POST" });
    state.game = body.state;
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

function renderMeeting() {
  const meeting = state.game.meeting;
  if (!meeting) {
    elements.meetingPanel.hidden = true;
    return;
  }

  elements.meetingPanel.hidden = false;
  const voteCount = Object.keys(meeting.votes).length;
  const eligibleCount = meeting.eligiblePlayerIds.length;
  const player = selectedPlayer();
  const living = state.game.players.filter((candidate) => candidate.alive && !candidate.ghost);
  const existingVote = meeting.votes[player.id];
  elements.meetingCount.textContent = `${voteCount}/${eligibleCount} votes`;
  elements.meetingReason.textContent = meeting.reason === "report" ? "A body was reported. Choose skip or vote to eject someone." : "The emergency button was pressed. Choose skip or vote to eject someone.";

  if (!player.alive || player.ghost || !meeting.eligiblePlayerIds.includes(player.id)) {
    elements.meetingControls.innerHTML = `<p class="role-rule">${player.name} cannot vote in this meeting.</p>`;
  } else {
    const targetButtons = living.map((target) => `<button class="button vote-button${existingVote === target.id ? " selected-vote" : ""}" data-vote="${target.id}" type="button">Eject ${target.name}</button>`).join("");
    elements.meetingControls.innerHTML = `<p class="role-rule">Voting as <strong>${player.name}</strong>. Other players cannot see your role.</p><div class="vote-buttons"><button class="button vote-button${existingVote === "skip" ? " selected-vote" : ""}" data-vote="skip" type="button">Skip vote</button>${targetButtons}</div><button class="button button-primary resolve-button" data-resolve-meeting type="button">Resolve current votes</button>`;
    elements.meetingControls.querySelectorAll("[data-vote]").forEach((button) => button.addEventListener("click", () => sendAction({ type: "vote", actorId: player.id, choice: button.dataset.vote })));
    elements.meetingControls.querySelector("[data-resolve-meeting]").addEventListener("click", () => sendAction({ type: "resolve-meeting", actorId: player.id }));
  }

  const tally = {};
  Object.values(meeting.votes).forEach((choice) => { tally[choice] = (tally[choice] || 0) + 1; });
  elements.meetingTally.innerHTML = Object.entries(tally).length ? Object.entries(tally).map(([choice, count]) => `<span class="vote-tally"><strong>${choice === "skip" ? "Skip" : state.game.players.find((candidate) => candidate.id === choice)?.name || "Unknown"}</strong><span>${count}</span></span>`).join("") : "No votes yet.";
}

function renderHeader() {
  elements.roundStatus.textContent = state.game.winner ? `${capitalize(state.game.winner)} win` : "Round in progress";
  elements.winnerBanner.textContent = state.game.winner ? `${capitalize(state.game.winner)} win this round!` : "";
}

function renderMapHud() {
  const player = selectedPlayer();
  const roleInfo = state.rules.roles.find((role) => role.id === player.role);
  elements.mapPlayerStatus.textContent = `${player.name} • ${roleInfo?.label || "Crewmate"}`;
  const taskPercent = player.tasks.length ? Math.round((player.completedTaskIds.length / player.tasks.length) * 100) : 0;
  elements.mapTaskStatus.textContent = `Tasks ${player.completedTaskIds.length}/${player.tasks.length}`;
  elements.mapTaskFill.style.width = `${taskPercent}%`;
  elements.mapTaskProgress.setAttribute("aria-valuenow", String(taskPercent));
  elements.sabotageAlert.hidden = !state.game.sabotage;
  elements.sabotageAlert.textContent = state.game.sabotage ? `⚠ ${state.game.sabotage.label} • repair in ${state.game.sabotage.room}` : "";
  elements.mapTaskButton.disabled = !player.alive || player.ghost || Boolean(state.game.meeting) || player.completedTaskIds.length >= player.tasks.length;
  elements.mapEmergencyButton.disabled = !player.alive || player.ghost || player.inVent || Boolean(state.game.meeting);
}

function renderLegend() {
  elements.roleLegend.innerHTML = state.rules.roles.map((role) => `<div class="legend-item"><span class="legend-name" style="--role-color:${role.color}">${role.label}</span><span class="legend-rule">${role.rule}</span></div>`).join("");
}

function render() {
  renderActivePlayerSelect();
  renderMapHud();
  renderMap();
  renderRoster();
  renderSelectedPlayer();
  renderEvents();
  renderBroadcast();
  renderMeeting();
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
elements.activePlayerSelect.addEventListener("change", () => setSelectedPlayer(elements.activePlayerSelect.value));
elements.mapTaskButton.addEventListener("click", () => sendAction({ type: "task", actorId: selectedPlayer().id }));
elements.mapEmergencyButton.addEventListener("click", () => sendAction({ type: "emergency", actorId: selectedPlayer().id }));
document.querySelectorAll("[data-map-dx]").forEach((button) => button.addEventListener("click", () => sendAction({ type: "move", actorId: selectedPlayer().id, dx: Number(button.dataset.mapDx), dy: Number(button.dataset.mapDy) })));
elements.shipBoard.addEventListener("click", (event) => {
  if (busy || !state.game || state.game.meeting || event.target.closest("button, .map-hud, .map-action-bar, .map-dpad")) return;
  const bounds = elements.shipBoard.getBoundingClientRect();
  const x = ((event.clientX - bounds.left - state.mapView.panX) / (bounds.width * state.mapView.zoom)) * 100;
  const y = ((event.clientY - bounds.top - state.mapView.panY) / (bounds.height * state.mapView.zoom)) * 100;
  sendAction({ type: "move", actorId: selectedPlayer().id, x, y });
});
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

window.addEventListener("resize", () => {
  if (state.game) renderMap();
});

(async function start() {
  try {
    const [game, rules] = await Promise.all([requestJson(`/api/game?viewerId=${encodeURIComponent(state.selectedPlayerId)}`), requestJson("/api/rules")]);
    state.game = game;
    state.rules = rules;
    render();
  } catch (error) {
    showError(error.message);
  }
})();

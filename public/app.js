const state = { game: null, rules: null, selectedPlayerId: "nova", mapView: { zoom: 2, panX: 0, panY: 0 } };
let busy = false;

const elements = {
  shipBoard: document.querySelector("#shipBoard"), mapWorld: document.querySelector("#mapWorld"), taskMarkers: document.querySelector("#taskMarkers"), playerTokens: document.querySelector("#playerTokens"),
  activePlayerSelect: document.querySelector("#activePlayerSelect"), mapPlayerStatus: document.querySelector("#mapPlayerStatus"), mapTaskStatus: document.querySelector("#mapTaskStatus"), mapTaskFill: document.querySelector("#mapTaskFill"), taskMeter: document.querySelector(".task-meter"), mapLocation: document.querySelector("#mapLocation"), mapTaskButton: document.querySelector("#mapTaskButton"), mapEmergencyButton: document.querySelector("#mapEmergencyButton"), sabotageAlert: document.querySelector("#sabotageAlert"),
  roster: document.querySelector("#roster"), selectedPlayer: document.querySelector("#selectedPlayer"), actionControls: document.querySelector("#actionControls"), eventFeed: document.querySelector("#eventFeed"), broadcastMessage: document.querySelector("#broadcastMessage"), broadcastSource: document.querySelector("#broadcastSource"), broadcastError: document.querySelector("#broadcastError"), meetingPanel: document.querySelector("#meetingPanel"), meetingCount: document.querySelector("#meetingCount"), meetingReason: document.querySelector("#meetingReason"), meetingControls: document.querySelector("#meetingControls"), meetingTally: document.querySelector("#meetingTally"), winnerBanner: document.querySelector("#winnerBanner"), roundStatus: document.querySelector("#roundStatus"), roleLegend: document.querySelector("#roleLegend"),
};

const ROOM_POINTS = { Bridge: [20, 20], Medbay: [80, 20], Cafeteria: [50, 50], Reactor: [20, 80], "Engine Room": [80, 80], Corridors: [50, 28] };

async function requestJson(url, options) {
  const response = await fetch(url, options); const body = await response.json();
  if (!response.ok) throw new Error(body.error || "The ship could not complete that request.");
  return body;
}
function selectedPlayer() { return state.game.players.find((player) => player.id === state.selectedPlayerId) || state.game.players[0]; }
function currentTask(player) { return player.tasks[player.completedTaskIds.length] || null; }
function taskDone(player, task) { return player.completedTaskIds.includes(task.id); }

async function setSelectedPlayer(playerId) {
  state.selectedPlayerId = playerId;
  try { state.game = await requestJson(`/api/game?viewerId=${encodeURIComponent(playerId)}`); render(); } catch (error) { showError(error.message); }
}

function roomOffset(player, index) {
  const offsets = [{ x: 0, y: 0 }, { x: -4, y: 5 }, { x: 4, y: 5 }, { x: 0, y: -5 }]; const offset = offsets[index % offsets.length];
  return { left: Number(player.x) + offset.x, top: Number(player.y) + offset.y };
}

function renderMap() {
  const player = selectedPlayer(); elements.playerTokens.innerHTML = ""; elements.taskMarkers.innerHTML = "";
  const visible = state.game.players.filter((candidate) => candidate.id === player.id || (candidate.nearby && Number.isFinite(candidate.x) && Number.isFinite(candidate.y)));
  const roomCounts = {};
  visible.forEach((candidate) => {
    const index = roomCounts[candidate.room] || 0; roomCounts[candidate.room] = index + 1; const position = roomOffset(candidate, index);
    const token = document.createElement("button"); token.type = "button"; token.className = `player-token${candidate.ghost ? " ghost" : ""}${candidate.inVent ? " in-vent" : ""}${candidate.id === state.selectedPlayerId ? " selected" : ""}`;
    token.style.setProperty("--player-color", candidate.color); token.style.left = `${position.left}%`; token.style.top = `${position.top}%`;
    token.innerHTML = `<span class="crewmate" aria-hidden="true"><span class="crewmate-backpack"></span><span class="crewmate-body"><span class="crewmate-visor"></span><span class="crewmate-leg leg-left"></span><span class="crewmate-leg leg-right"></span></span></span><span class="token-name">${candidate.id === state.selectedPlayerId ? candidate.name : "Nearby"}</span>`;
    token.setAttribute("aria-label", `${candidate.id === state.selectedPlayerId ? candidate.name : "Nearby crewmate"}, ${candidate.ghost ? "ghost" : "alive"}`); token.addEventListener("click", () => setSelectedPlayer(candidate.id)); elements.playerTokens.append(token);
  });

  player.tasks.filter((task) => !taskDone(player, task)).forEach((task, index) => {
    const point = ROOM_POINTS[task.room] || ROOM_POINTS.Corridors; const marker = document.createElement("span"); marker.className = `task-marker${index === 0 ? " active" : ""}`; marker.style.left = `${point[0]}%`; marker.style.top = `${point[1]}%`; marker.textContent = "!"; marker.title = `${task.name} • ${task.room}`; elements.taskMarkers.append(marker);
  });

  const board = elements.shipBoard.getBoundingClientRect(); const zoom = state.mapView.zoom; const width = Math.max(board.width, 1); const height = Math.max(board.height, 1);
  const focusX = (Number(player.x) || 50) / 100 * width * zoom; const focusY = (Number(player.y) || 50) / 100 * height * zoom;
  const panX = Math.min(0, Math.max(width - width * zoom, width / 2 - focusX)); const panY = Math.min(0, Math.max(height - height * zoom, height / 2 - focusY));
  state.mapView.panX = panX; state.mapView.panY = panY; elements.mapWorld.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
}

function renderRoster() {
  elements.roster.innerHTML = "";
  state.game.players.forEach((player) => {
    const card = document.createElement("button"); card.type = "button"; card.className = `roster-card${player.id === state.selectedPlayerId ? " selected" : ""}`; card.style.setProperty("--player-color", player.color);
    const status = player.id === state.selectedPlayerId ? (player.inVent ? "In vent network" : player.ghost ? "Ghost" : player.room) : player.ghost ? "Ghost" : player.nearby ? "Nearby" : "Location hidden";
    card.innerHTML = `<span class="roster-top"><span class="color-dot"></span><span class="roster-name">${player.name}</span></span><span class="roster-role">Crewmate</span><span class="roster-status">${status}</span>`; card.addEventListener("click", () => setSelectedPlayer(player.id)); elements.roster.append(card);
  });
}

function renderActivePlayerSelect() { elements.activePlayerSelect.innerHTML = state.game.players.map((player) => `<option value="${player.id}">${player.name}</option>`).join(""); elements.activePlayerSelect.value = state.selectedPlayerId; }
function targetControl(label, targets, action, text = capitalize(action)) {
  const wrapper = document.createElement("div"); wrapper.className = "action-row"; const options = targets.length ? targets.map((target) => `<option value="${target.id}">${target.name}</option>`).join("") : `<option value="">No available target</option>`;
  wrapper.innerHTML = `<label class="control-label">${label}<select class="select-input" data-target-select ${targets.length ? "" : "disabled"}>${options}</select></label><button class="button" data-action="${action}" type="button" ${targets.length ? "" : "disabled"}>${text}</button>`; return wrapper;
}
function livingTargets(actor) { return state.game.players.filter((candidate) => candidate.alive && !candidate.ghost && candidate.id !== actor.id); }

function renderSelectedPlayer() {
  const player = selectedPlayer(); const roleInfo = state.rules.roles.find((role) => role.id === player.role); const tasks = player.tasks.map((task) => `<span class="task-item${taskDone(player, task) ? " done" : ""}"><span>${taskDone(player, task) ? "✓" : "○"} ${task.name}</span><span class="task-room">${task.room}</span></span>`).join("");
  elements.selectedPlayer.innerHTML = `<div class="selected-head"><div class="selected-avatar" style="--player-color:${player.color}">${player.name[0]}</div><div><div class="selected-name">${player.name}</div><div class="selected-meta">${player.inVent ? "Inside vent network" : player.ghost ? "Ghost" : `${player.room} • ${player.alive ? "Alive" : "Out"}`}</div></div></div><span class="role-chip" style="--player-color:${player.color}">${roleInfo?.label || "Private role"}</span><p class="role-rule">${roleInfo?.rule || "Only this player can see their role."}</p><div class="task-progress"><strong>${player.completedTaskIds.length}/${player.tasks.length} tasks</strong><div class="task-list">${tasks}</div></div>`;
  renderActionControls(player);
}

function renderActionControls(player) {
  elements.actionControls.innerHTML = "";
  if (state.game.status !== "playing") { elements.actionControls.innerHTML = `<p class="role-rule">The round is over. Start a new round to play again.</p>`; return; }
  if (state.game.meeting) { elements.actionControls.innerHTML = `<p class="role-rule">A meeting is active. Cast your vote above.</p>`; return; }
  if (player.ghost) { elements.actionControls.innerHTML = `<button class="button button-primary" data-action="ghost" type="button">Send spectral ping</button>`; bindActionButtons(); return; }
  if (player.inVent) {
    const choices = state.rules.vents.filter((vent) => vent.id !== player.ventId).map((vent) => `<option value="${vent.id}">${vent.label}</option>`).join("");
    elements.actionControls.innerHTML = `<div class="vent-status">You are hidden in the vent network.</div><div class="action-row"><label class="control-label">Travel to<select class="select-input" data-vent-select>${choices}</select></label><button class="button" data-action="vent-travel" type="button">Travel</button></div><button class="button button-primary" data-action="vent-exit" type="button">Come out here</button>`; bindActionButtons(); return;
  }

  const task = currentTask(player); const taskButton = document.createElement("button"); taskButton.className = "button button-primary"; taskButton.type = "button"; taskButton.dataset.action = "task"; taskButton.textContent = task ? (player.room === task.room ? `Finish ${task.name}` : `Go to ${task.room} for task`) : "All tasks done"; taskButton.disabled = !task; elements.actionControls.append(taskButton);
  if (["engineer", "killer"].includes(player.role)) elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button" data-action="vent-enter" type="button">Enter nearby vent</button>`);
  if (player.role === "killer") elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button sabotage-button" data-action="sabotage" type="button" ${state.game.sabotage ? "disabled" : ""}>${state.game.sabotage ? "Ship problem active" : "Trigger reactor sabotage"}</button>`);
  if (state.game.sabotage && player.role !== "killer") elements.actionControls.insertAdjacentHTML("beforeend", player.room === state.game.sabotage.room ? `<button class="button repair-button" data-action="repair" type="button">Repair reactor power</button>` : `<p class="sabotage-note">Ship problem active. Go to ${state.game.sabotage.room} to repair it.</p>`);
  if (player.role === "killer") elements.actionControls.append(targetControl("Choose someone to eliminate", livingTargets(player), "eliminate", "Eliminate"));
  if (player.role === "police") elements.actionControls.append(targetControl("Choose a suspect to eject", livingTargets(player), "eject", "Eject"));
  if (player.role === "healer") { const control = targetControl("Choose a ghost to revive", state.game.players.filter((candidate) => candidate.ghost), "revive", "Revive"); if (state.game.healerUsed) control.querySelector("button").disabled = true; elements.actionControls.append(control); }
  const bodies = state.game.players.filter((candidate) => candidate.ghost && candidate.room === player.room && !state.game.reportedBodyIds.includes(candidate.id)); if (bodies.length) elements.actionControls.append(targetControl("Report a body here", bodies, "report", "Report"));
  elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button emergency-button" data-action="emergency" type="button">Press emergency button</button>`);
  elements.actionControls.insertAdjacentHTML("beforeend", `<div class="movement-panel"><div class="movement-label">Move with arrow keys, WASD, or these buttons</div><div class="direction-pad"><span></span><button class="button direction-button" data-move-dx="0" data-move-dy="-5" type="button" aria-label="Move up">▲</button><span></span><button class="button direction-button" data-move-dx="-5" data-move-dy="0" type="button" aria-label="Move left">◀</button><button class="button direction-button" data-move-dx="0" data-move-dy="5" type="button" aria-label="Move down">▼</button><button class="button direction-button" data-move-dx="5" data-move-dy="0" type="button" aria-label="Move right">▶</button></div></div>`);
  bindActionButtons();
}

function bindActionButtons() {
  elements.actionControls.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => {
    const row = button.closest(".action-row"); sendAction({ type: button.dataset.action, actorId: selectedPlayer().id, targetId: row?.querySelector("[data-target-select]")?.value, bodyId: row?.querySelector("[data-target-select]")?.value, ventId: row?.querySelector("[data-vent-select]")?.value, viewerId: selectedPlayer().id });
  }));
  elements.actionControls.querySelectorAll("[data-move-dx]").forEach((button) => button.addEventListener("click", () => sendAction({ type: "move", actorId: selectedPlayer().id, dx: Number(button.dataset.moveDx), dy: Number(button.dataset.moveDy) })));
}

async function sendAction(action) {
  if (busy) return; setBusy(true);
  try { const body = await requestJson("/api/game/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...action, viewerId: action.viewerId || state.selectedPlayerId }) }); state.game = body.state; render(); } catch (error) { showError(error.message); } finally { setBusy(false); }
}
async function runCommand(command) {
  if (busy) return; setBusy(true);
  try { const body = await requestJson("/api/ai/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, viewerId: state.selectedPlayerId }) }); state.game = body.state; render(); } catch (error) { showError(error.message); } finally { setBusy(false); }
}
async function resetGame() {
  if (busy) return; setBusy(true);
  try { const body = await requestJson(`/api/game/reset?viewerId=${encodeURIComponent(state.selectedPlayerId)}`, { method: "POST" }); state.game = body.state; render(); } catch (error) { showError(error.message); } finally { setBusy(false); }
}

function renderMapHud() {
  const player = selectedPlayer(); const roleInfo = state.rules.roles.find((role) => role.id === player.role); const percent = player.tasks.length ? Math.round(player.completedTaskIds.length / player.tasks.length * 100) : 0;
  elements.mapPlayerStatus.textContent = `${player.name} • ${roleInfo?.label || "Crewmate"}`; elements.mapTaskStatus.textContent = `Tasks ${player.completedTaskIds.length}/${player.tasks.length}`; elements.mapTaskFill.style.width = `${percent}%`; elements.taskMeter.setAttribute("aria-valuenow", String(percent)); elements.mapLocation.textContent = player.inVent ? "Vent network" : player.ghost ? "Ghost view" : player.room;
  const task = currentTask(player); elements.mapTaskButton.disabled = !task || player.ghost || !player.alive || Boolean(state.game.meeting); elements.mapTaskButton.textContent = task ? (player.room === task.room ? "Do task" : `Go to ${task.room}`) : "Tasks done"; elements.mapEmergencyButton.disabled = !player.alive || player.ghost || player.inVent || Boolean(state.game.meeting);
  elements.sabotageAlert.hidden = !state.game.sabotage; elements.sabotageAlert.textContent = state.game.sabotage ? `⚠ ${state.game.sabotage.label} • repair in ${state.game.sabotage.room}` : "";
}
function renderEvents() { elements.eventFeed.innerHTML = state.game.events.slice(0, 9).map((item) => `<div class="event-item">${item.text}<span class="event-time">${formatTime(item.at)}</span></div>`).join(""); }
function renderBroadcast() { const latest = state.game.broadcasts[state.game.broadcasts.length - 1]; elements.broadcastMessage.textContent = latest?.message || "Ship AI is waiting for an event."; elements.broadcastSource.textContent = latest?.source || "Local"; elements.broadcastError.textContent = latest?.errorMessage ? `AI note: ${latest.errorMessage}` : ""; }
function renderMeeting() {
  const meeting = state.game.meeting; if (!meeting) { elements.meetingPanel.hidden = true; return; } elements.meetingPanel.hidden = false;
  const player = selectedPlayer(); const living = state.game.players.filter((candidate) => candidate.alive && !candidate.ghost); const existingVote = meeting.votes[player.id]; elements.meetingCount.textContent = `${Object.keys(meeting.votes).length}/${meeting.eligiblePlayerIds.length} votes`; elements.meetingReason.textContent = meeting.reason === "report" ? "A body was reported. Vote for a player or skip." : "Emergency meeting. Talk it out, then vote.";
  if (!player.alive || player.ghost || !meeting.eligiblePlayerIds.includes(player.id)) elements.meetingControls.innerHTML = `<p class="role-rule">${player.name} cannot vote in this meeting.</p>`;
  else { const targets = living.map((target) => `<button class="button vote-button${existingVote === target.id ? " selected-vote" : ""}" data-vote="${target.id}" type="button">Eject ${target.name}</button>`).join(""); elements.meetingControls.innerHTML = `<p class="role-rule">Voting as <strong>${player.name}</strong>. Roles stay private.</p><div class="vote-buttons"><button class="button vote-button${existingVote === "skip" ? " selected-vote" : ""}" data-vote="skip" type="button">Skip vote</button>${targets}</div><button class="button button-primary resolve-button" data-resolve-meeting type="button">Resolve votes</button>`; elements.meetingControls.querySelectorAll("[data-vote]").forEach((button) => button.addEventListener("click", () => sendAction({ type: "vote", actorId: player.id, choice: button.dataset.vote }))); elements.meetingControls.querySelector("[data-resolve-meeting]").addEventListener("click", () => sendAction({ type: "resolve-meeting", actorId: player.id })); }
  const tally = {}; Object.values(meeting.votes).forEach((choice) => { tally[choice] = (tally[choice] || 0) + 1; }); elements.meetingTally.innerHTML = Object.entries(tally).length ? Object.entries(tally).map(([choice, count]) => `<span class="vote-tally"><strong>${choice === "skip" ? "Skip" : state.game.players.find((candidate) => candidate.id === choice)?.name || "Unknown"}</strong><span>${count}</span></span>`).join("") : "No votes yet.";
}
function renderHeader() { elements.roundStatus.textContent = state.game.winner ? `${capitalize(state.game.winner)} win` : "Round in progress"; elements.winnerBanner.textContent = state.game.winner ? `${capitalize(state.game.winner)} win this round!` : ""; }
function renderLegend() { elements.roleLegend.innerHTML = state.rules.roles.map((role) => `<div class="legend-item"><span class="legend-name" style="--role-color:${role.color}">${role.label}</span><span class="legend-rule">${role.rule}</span></div>`).join(""); }
function render() { renderActivePlayerSelect(); renderMapHud(); renderMap(); renderRoster(); renderSelectedPlayer(); renderEvents(); renderBroadcast(); renderMeeting(); renderHeader(); renderLegend(); }
function setBusy(value) { busy = value; document.querySelectorAll("button").forEach((button) => { if (value) button.disabled = true; }); if (!value && state.game) render(); }
function showError(message) { elements.broadcastError.textContent = message; }
function capitalize(value) { return value ? value[0].toUpperCase() + value.slice(1) : ""; }
function formatTime(value) { return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }

document.querySelector("#resetButton").addEventListener("click", resetGame); elements.activePlayerSelect.addEventListener("change", () => setSelectedPlayer(elements.activePlayerSelect.value)); elements.mapTaskButton.addEventListener("click", () => sendAction({ type: "task", actorId: selectedPlayer().id })); elements.mapEmergencyButton.addEventListener("click", () => sendAction({ type: "emergency", actorId: selectedPlayer().id }));
document.querySelectorAll("[data-map-dx]").forEach((button) => button.addEventListener("click", () => sendAction({ type: "move", actorId: selectedPlayer().id, dx: Number(button.dataset.mapDx), dy: Number(button.dataset.mapDy) })));
elements.shipBoard.addEventListener("click", (event) => { if (busy || !state.game || state.game.meeting || event.target.closest("button, .map-topbar, .map-bottom, .sabotage-alert")) return; const bounds = elements.shipBoard.getBoundingClientRect(); const x = ((event.clientX - bounds.left - state.mapView.panX) / (bounds.width * state.mapView.zoom)) * 100; const y = ((event.clientY - bounds.top - state.mapView.panY) / (bounds.height * state.mapView.zoom)) * 100; sendAction({ type: "move", actorId: selectedPlayer().id, x, y }); });
document.querySelectorAll("[data-command]").forEach((button) => button.addEventListener("click", () => runCommand(button.dataset.command))); document.querySelector("#commandForm").addEventListener("submit", (event) => { event.preventDefault(); const input = document.querySelector("#commandInput"); runCommand(input.value); input.value = ""; });
window.addEventListener("keydown", (event) => { if (busy || !state.game || ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return; const moves = { ArrowUp: [0, -5], w: [0, -5], ArrowDown: [0, 5], s: [0, 5], ArrowLeft: [-5, 0], a: [-5, 0], ArrowRight: [5, 0], d: [5, 0] }; const move = moves[event.key]; if (!move) return; event.preventDefault(); sendAction({ type: "move", actorId: selectedPlayer().id, dx: move[0], dy: move[1] }); });
window.addEventListener("resize", () => { if (state.game) renderMap(); });

(async function start() { try { const [game, rules] = await Promise.all([requestJson(`/api/game?viewerId=${encodeURIComponent(state.selectedPlayerId)}`), requestJson("/api/rules")]); state.game = game; state.rules = rules; render(); } catch (error) { showError(error.message); } }());

import { ShipModel } from "./model.js?v=20261217-movement-fix";
import { ShipView } from "./view.js?v=20261217-movement-fix";

const elementIds = [
  "shipBoard", "renderCanvas", "assignedPlayerBadge", "mapPlayerStatus", "mapTaskStatus", "mapTaskFill", "mapLocation", "mapTaskButton", "mapEmergencyButton", "sabotageAlert", "taskMeter", "roster", "selectedPlayer", "actionControls", "eventFeed", "broadcastMessage", "broadcastSource", "broadcastError", "meetingPanel", "meetingCount", "meetingReason", "meetingControls", "meetingTally", "winnerBanner", "roundStatus", "roleLegend", "developerPanel", "modelCanvas", "modelSnapshot", "startScreen", "assignedPlayerName", "startButton", "roleRevealScreen", "revealPlayerName", "revealRoleButton", "roleRevealPending", "roleRevealDetails", "revealRoleName", "revealRoleRule", "enterGameButton", "gameOverScreen", "gameOverTitle", "gameOverMessage", "playAgainButton",
];

export async function startController() {
  const elements = Object.fromEntries(elementIds.map((id) => [id, document.getElementById(id)]));
  elements.taskMeter = document.querySelector(".task-meter");
  const model = new ShipModel();
  model.setViewer(window.localStorage.getItem("learnToPlay.assignedPlayer") || "nova");
  window.localStorage.setItem("learnToPlay.assignedPlayer", model.activePlayerId);
  const controller = new ShipController(model, elements);
  await controller.start();
}

class ShipController {
  constructor(model, elements) {
    this.model = model;
    this.elements = elements;
    this.busy = false;
    this.heldKeys = new Set();
    this.movementFrame = 0;
    this.movementRequestsInFlight = 0;
    this.movementSequence = 0;
    this.latestMovementResponse = 0;
    this.lastMovementAt = 0;
    this.lastMovementWasActive = false;
    this.responseGeneration = 0;
    this.view = new ShipView(elements, {
      activePlayerId: () => this.model.activePlayerId,
      onAction: (action) => this.sendAction(action),
      onMapMove: (x, y) => this.sendAction({ type: "move", actorId: this.model.activePlayerId, x, y }),
    });
  }

  async start() {
    this.bindControls();
    try {
      await this.view.init();
      const [game, rules] = await Promise.all([this.requestJson(`/api/game?viewerId=${encodeURIComponent(this.model.activePlayerId)}`), this.requestJson("/api/rules")]);
      this.model.setRules(rules);
      this.model.applyResponse(game);
      this.render();
      window.setInterval(() => this.refreshState(), 3000);
    } catch (error) {
      this.view.setError(error.message);
    }
  }

  async requestJson(url, options) {
    const response = await fetch(url, options);
    const body = await response.json();
    if (!response.ok) { const error = new Error(body.error || "The ship could not complete that request."); error.status = response.status; throw error; }
    return body;
  }

  bindControls() {
    document.querySelector("#resetButton").addEventListener("click", () => this.resetGame());
    this.elements.startButton.addEventListener("click", () => this.startGame());
    this.elements.revealRoleButton.addEventListener("click", () => { this.model.revealRole(); this.render(); });
    this.elements.enterGameButton.addEventListener("click", () => { this.model.enterGame(); this.render(); });
    this.elements.playAgainButton.addEventListener("click", () => this.resetGame(true));
    this.elements.mapTaskButton.addEventListener("click", () => this.handleTaskButton());
    this.elements.mapEmergencyButton.addEventListener("click", () => this.sendAction({ type: "emergency", actorId: this.model.activePlayerId }));
    document.querySelectorAll("[data-map-dx]").forEach((button) => button.addEventListener("click", () => this.sendMovement({ x: Number(button.dataset.mapDx) / 5, y: -Number(button.dataset.mapDy) / 5 }, performance.now())));
    document.querySelectorAll("[data-command]").forEach((button) => button.addEventListener("click", () => this.runCommand(button.dataset.command)));
    document.querySelector("#commandForm").addEventListener("submit", (event) => { event.preventDefault(); const input = document.querySelector("#commandInput"); this.runCommand(input.value); input.value = ""; });
    const movementKeys = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d"]);
    window.addEventListener("keydown", (event) => {
      if (!this.model.state || this.model.phase !== "playing" || this.model.lobby || ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName) || !movementKeys.has(event.key)) return;
      event.preventDefault(); this.heldKeys.add(event.key); this.startMovementLoop();
    });
    window.addEventListener("keyup", (event) => { if (movementKeys.has(event.key)) { event.preventDefault(); this.heldKeys.delete(event.key); this.startMovementLoop(); } });
    window.addEventListener("blur", () => { this.heldKeys.clear(); this.startMovementLoop(); });
  }

  movementVector() {
    const vector = { x: 0, y: 0 };
    for (const key of this.heldKeys) {
      if (key === "ArrowUp" || key === "w") vector.y += 1;
      if (key === "ArrowDown" || key === "s") vector.y -= 1;
      if (key === "ArrowLeft" || key === "a") vector.x -= 1;
      if (key === "ArrowRight" || key === "d") vector.x += 1;
    }
    const length = Math.hypot(vector.x, vector.y) || 1;
    return { x: vector.x / length, y: vector.y / length };
  }

  startMovementLoop() {
    if (this.movementFrame) return;
    const frame = (timestamp) => {
      const active = this.heldKeys.size > 0;
      const shouldSend = active || this.lastMovementWasActive;
      if (shouldSend && !this.busy && this.model.phase === "playing" && !this.model.lobby && this.movementRequestsInFlight < 1 && timestamp - this.lastMovementAt >= 50) this.sendMovement(this.movementVector(), timestamp);
      if (this.heldKeys.size || this.lastMovementWasActive || this.movementRequestsInFlight) this.movementFrame = window.requestAnimationFrame(frame);
      else this.movementFrame = 0;
    };
    this.movementFrame = window.requestAnimationFrame(frame);
  }

  async sendMovement(vector, timestamp) {
    if (this.model.phase !== "playing" || this.model.lobby || this.busy) return;
    const generation = this.responseGeneration;
    const sequence = ++this.movementSequence;
    this.movementRequestsInFlight += 1;
    const dtMs = 55;
    this.lastMovementAt = timestamp;
    try {
      let body;
      try {
        body = await this.requestJson("/api/game/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "move", actorId: this.model.activePlayerId, viewerId: this.model.activePlayerId, inputX: vector.x, inputY: vector.y, dtMs }) });
      } catch (error) {
        if (error.status !== 409 || generation !== this.responseGeneration) throw error;
        await this.recoverFromLobby(generation);
        body = await this.requestJson("/api/game/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "move", actorId: this.model.activePlayerId, viewerId: this.model.activePlayerId, inputX: vector.x, inputY: vector.y, dtMs }) });
      }
      if (generation === this.responseGeneration && sequence >= this.latestMovementResponse) { this.latestMovementResponse = sequence; this.model.applyResponse(body); this.render(); }
      this.lastMovementWasActive = this.heldKeys.size > 0;
    } catch (error) { if (generation === this.responseGeneration) this.view.setError(error.message); if (!this.heldKeys.size) this.lastMovementWasActive = false; }
    finally { this.movementRequestsInFlight -= 1; this.startMovementLoop(); }
  }

  async refreshState() {
    if (this.busy || !this.model.state || this.heldKeys.size || this.movementRequestsInFlight) return;
    const generation = this.responseGeneration;
    try { const body = await this.requestJson(`/api/game?viewerId=${encodeURIComponent(this.model.activePlayerId)}`); if (generation === this.responseGeneration) { this.model.applyResponse(body); this.render(); } } catch (error) { if (generation === this.responseGeneration) this.view.setError(error.message); }
  }

  async sendAction(action) {
    if (this.busy) return; this.setBusy(true);
    const generation = this.responseGeneration;
    try {
      let body;
      try {
        body = await this.requestJson("/api/game/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...action, viewerId: action.viewerId || this.model.activePlayerId }) });
      } catch (error) {
        if (error.status !== 409 || generation !== this.responseGeneration) throw error;
        await this.recoverFromLobby(generation);
        body = await this.requestJson("/api/game/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...action, viewerId: action.viewerId || this.model.activePlayerId }) });
      }
      if (generation === this.responseGeneration) { this.model.applyResponse(body); this.render(); }
    } catch (error) { if (generation === this.responseGeneration) this.view.setError(error.message); } finally { this.setBusy(false); }
  }

  handleTaskButton() {
    const player = this.model.activePlayer; const task = this.model.currentTask;
    if (!player || !task) return;
    if (player.room !== task.room) return this.view.setError(`You are in ${player.room}. Move to ${task.room} before using this task station.`);
    if (!this.model.taskIsActive) return this.sendAction({ type: "start-task", actorId: player.id });
    return this.sendAction({ type: "task-interact", actorId: player.id, interaction: task.kind });
  }

  async runCommand(command) {
    if (this.busy) return; this.setBusy(true);
    const generation = this.responseGeneration;
    try {
      const body = await this.requestJson("/api/ai/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, viewerId: this.model.activePlayerId }) });
      if (generation === this.responseGeneration) { this.model.applyResponse(body); this.render(); }
    } catch (error) { if (generation === this.responseGeneration) this.view.setError(error.message); } finally { this.setBusy(false); }
  }

  async startGame() {
    if (this.busy) return; this.setBusy(true);
    const generation = this.responseGeneration;
    this.model.beginRoleReveal();
    this.render();
    try {
      const body = await this.requestJson(`/api/game/start?viewerId=${encodeURIComponent(this.model.activePlayerId)}`, { method: "POST" });
      if (generation === this.responseGeneration) { this.model.applyResponse(body); this.model.beginRoleReveal(); this.render(); }
    } catch (error) {
      if (generation === this.responseGeneration) {
        this.model.phase = "start";
        this.render();
        this.view.setError(error.message);
      }
    } finally { this.setBusy(false); }
  }

  async recoverFromLobby(generation) {
    const body = await this.requestJson(`/api/game/start?viewerId=${encodeURIComponent(this.model.activePlayerId)}`, { method: "POST" });
    if (generation !== this.responseGeneration) return;
    this.model.applyResponse(body);
    this.model.revealRole();
    this.model.enterGame();
    this.render();
  }

  async resetGame(startImmediately = false) {
    if (this.busy) return; this.setBusy(true);
    const generation = ++this.responseGeneration;
    this.heldKeys.clear(); this.lastMovementWasActive = false; this.movementSequence += 1;
    this.model.beginReplay(); this.render();
    try {
      const body = await this.requestJson(`/api/game/reset?viewerId=${encodeURIComponent(this.model.activePlayerId)}`, { method: "POST" });
      if (generation !== this.responseGeneration) return;
      this.model.applyResponse(body);
      if (startImmediately) {
        const started = await this.requestJson(`/api/game/start?viewerId=${encodeURIComponent(this.model.activePlayerId)}`, { method: "POST" });
        if (generation === this.responseGeneration) { this.model.applyResponse(started); this.model.revealRole(); this.model.enterGame(); this.render(); }
      } else { this.model.beginReplay(); this.render(); }
    } catch (error) { if (generation === this.responseGeneration) this.view.setError(error.message); } finally { this.setBusy(false); }
  }

  render() {
    const assigned = this.model.activePlayer;
    this.elements.assignedPlayerBadge.textContent = assigned ? `Assigned player: ${assigned.name}` : "Assigned player";
    this.view.render(this.model);
  }

  setBusy(value) {
    this.busy = value;
    document.querySelectorAll("button").forEach((button) => {
      if (value) {
        button.dataset.busyDisabled = button.disabled ? "1" : "0";
        button.disabled = true;
      } else if (button.dataset.busyDisabled) {
        button.disabled = button.dataset.busyDisabled === "1";
        delete button.dataset.busyDisabled;
      }
    });
    if (!value && this.model.state) this.render();
  }
}

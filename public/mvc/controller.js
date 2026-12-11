import { ShipModel } from "./model.js";
import { ShipView } from "./view.js";

const elementIds = [
  "shipBoard", "renderCanvas", "activePlayerSelect", "mapPlayerStatus", "mapTaskStatus", "mapTaskFill", "mapLocation", "mapTaskButton", "mapEmergencyButton", "sabotageAlert", "taskMeter", "roster", "selectedPlayer", "actionControls", "eventFeed", "broadcastMessage", "broadcastSource", "broadcastError", "meetingPanel", "meetingCount", "meetingReason", "meetingControls", "meetingTally", "winnerBanner", "roundStatus", "roleLegend", "developerPanel", "modelCanvas", "modelSnapshot",
];

export async function startController() {
  const elements = Object.fromEntries(elementIds.map((id) => [id, document.getElementById(id)]));
  elements.taskMeter = document.querySelector(".task-meter");
  const model = new ShipModel();
  const controller = new ShipController(model, elements);
  await controller.start();
}

class ShipController {
  constructor(model, elements) {
    this.model = model;
    this.elements = elements;
    this.busy = false;
    this.view = new ShipView(elements, {
      activePlayerId: () => this.model.activePlayerId,
      onAction: (action) => this.sendAction(action),
      onSelectPlayer: (playerId) => this.selectPlayer(playerId),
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
    if (!response.ok) throw new Error(body.error || "The ship could not complete that request.");
    return body;
  }

  bindControls() {
    this.elements.activePlayerSelect.addEventListener("change", () => this.selectPlayer(this.elements.activePlayerSelect.value));
    document.querySelector("#resetButton").addEventListener("click", () => this.resetGame());
    this.elements.mapTaskButton.addEventListener("click", () => this.handleTaskButton());
    this.elements.mapEmergencyButton.addEventListener("click", () => this.sendAction({ type: "emergency", actorId: this.model.activePlayerId }));
    document.querySelectorAll("[data-map-dx]").forEach((button) => button.addEventListener("click", () => this.sendAction({ type: "move", actorId: this.model.activePlayerId, dx: Number(button.dataset.mapDx), dy: Number(button.dataset.mapDy) })));
    document.querySelectorAll("[data-command]").forEach((button) => button.addEventListener("click", () => this.runCommand(button.dataset.command)));
    document.querySelector("#commandForm").addEventListener("submit", (event) => { event.preventDefault(); const input = document.querySelector("#commandInput"); this.runCommand(input.value); input.value = ""; });
    window.addEventListener("keydown", (event) => {
      if (this.busy || !this.model.state || ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      const moves = { ArrowUp: [0, -5], w: [0, -5], ArrowDown: [0, 5], s: [0, 5], ArrowLeft: [-5, 0], a: [-5, 0], ArrowRight: [5, 0], d: [5, 0] };
      const move = moves[event.key]; if (!move) return; event.preventDefault(); this.sendAction({ type: "move", actorId: this.model.activePlayerId, dx: move[0], dy: move[1] });
    });
  }

  async selectPlayer(playerId) {
    this.model.setViewer(playerId);
    try { const body = await this.requestJson(`/api/game?viewerId=${encodeURIComponent(playerId)}`); this.model.applyResponse(body); this.render(); } catch (error) { this.view.setError(error.message); }
  }

  async refreshState() {
    if (this.busy || !this.model.state) return;
    try { this.model.applyResponse(await this.requestJson(`/api/game?viewerId=${encodeURIComponent(this.model.activePlayerId)}`)); this.render(); } catch (error) { this.view.setError(error.message); }
  }

  async sendAction(action) {
    if (this.busy) return; this.setBusy(true);
    try {
      const body = await this.requestJson("/api/game/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...action, viewerId: action.viewerId || this.model.activePlayerId }) });
      this.model.applyResponse(body); this.render();
    } catch (error) { this.view.setError(error.message); } finally { this.setBusy(false); }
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
    try {
      const body = await this.requestJson("/api/ai/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, viewerId: this.model.activePlayerId }) });
      this.model.applyResponse(body); this.render();
    } catch (error) { this.view.setError(error.message); } finally { this.setBusy(false); }
  }

  async resetGame() {
    if (this.busy) return; this.setBusy(true);
    try { const body = await this.requestJson(`/api/game/reset?viewerId=${encodeURIComponent(this.model.activePlayerId)}`, { method: "POST" }); this.model.applyResponse(body); this.render(); } catch (error) { this.view.setError(error.message); } finally { this.setBusy(false); }
  }

  render() {
    this.elements.activePlayerSelect.innerHTML = this.model.state.players.map((player) => `<option value="${player.id}">${player.name}</option>`).join("");
    this.elements.activePlayerSelect.value = this.model.activePlayerId;
    this.view.render(this.model);
  }

  setBusy(value) { this.busy = value; document.querySelectorAll("button").forEach((button) => { if (value) button.disabled = true; }); if (!value && this.model.state) this.render(); }
}

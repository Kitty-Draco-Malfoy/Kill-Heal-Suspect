export class ShipModel {
  constructor() {
    this.state = null;
    this.rules = null;
    this.activePlayerId = "nova";
    this.developerMode = false;
    this.lobby = true;
    this.phase = "start";
    this.roleRevealed = false;
  }

  setRules(rules) { this.rules = rules; }

  setViewer(playerId) { this.activePlayerId = playerId; }

  applyResponse(response) {
    this.state = response.state;
    if (typeof response.developer === "boolean") this.developerMode = response.developer;
    if (typeof response.lobby === "boolean") this.lobby = response.lobby;
    if (this.state?.winner && this.phase === "playing") this.phase = "gameover";
  }

  beginRoleReveal() { this.phase = "reveal"; }
  revealRole() { this.roleRevealed = true; }
  enterGame() { this.phase = "playing"; }
  beginReplay() { this.phase = "start"; this.roleRevealed = false; this.lobby = true; }

  get activePlayer() {
    return this.state?.players.find((player) => player.id === this.activePlayerId) || this.state?.players[0] || null;
  }

  get currentTask() {
    const player = this.activePlayer;
    return player?.tasks[player.completedTaskIds.length] || null;
  }

  get taskProgress() {
    return this.activePlayer?.taskProgress || 0;
  }

  get taskIsActive() {
    return Boolean(this.activePlayer?.activeTaskId && this.currentTask?.id === this.activePlayer.activeTaskId);
  }

  isTaskDone(player, task) { return player.completedTaskIds.includes(task.id); }
}

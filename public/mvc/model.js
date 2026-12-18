export class ShipModel {
  constructor() {
    this.state = null;
    this.rules = null;
    this.activePlayerId = "nova";
    this.developerMode = false;
    this.lobby = true;
    this.sessionStarted = false;
    this.phase = "start";
    this.roleRevealed = false;
  }

  setRules(rules) { this.rules = rules; }

  setViewer(playerId) { this.activePlayerId = playerId; }

  applyResponse(response) {
    const staleLobbyResponse = response.lobby === true && this.sessionStarted;
    if (!staleLobbyResponse && response.state) this.state = response.state;
    if (typeof response.developer === "boolean") this.developerMode = response.developer;
    if (response.lobby === false) {
      this.sessionStarted = true;
      this.lobby = false;
    } else if (response.lobby === true) {
      // A cold serverless instance can report its default lobby state after
      // this viewer has already started the round. Do not put the client back
      // into the lobby because of that stale/default response.
      this.lobby = this.sessionStarted ? false : true;
    }
    if (this.state?.winner && this.phase === "playing") this.phase = "gameover";
  }

  beginRoleReveal() { this.phase = "reveal"; this.sessionStarted = true; this.lobby = false; }
  revealRole() { this.roleRevealed = true; }
  enterGame() { this.phase = "playing"; this.sessionStarted = true; this.lobby = false; }
  beginReplay() { this.phase = "start"; this.roleRevealed = false; this.lobby = true; this.sessionStarted = false; }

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

const ROOM_LAYOUT = {
  Bridge: { x: -8, z: -5, width: 5, depth: 4, color: "#315a77" },
  Medbay: { x: 8, z: -5, width: 5, depth: 4, color: "#386c70" },
  Cafeteria: { x: 0, z: 0, width: 6, depth: 5, color: "#695a43" },
  Reactor: { x: -8, z: 5, width: 5, depth: 4, color: "#643c55" },
  "Engine Room": { x: 8, z: 5, width: 5, depth: 4, color: "#435878" },
  Corridors: { x: 0, z: -3.3, width: 4, depth: 2, color: "#34415d" },
};

export class ShipView {
  constructor(elements, handlers) {
    this.elements = elements;
    this.handlers = handlers;
    this.BABYLON = globalThis.BABYLON;
    this.engine = null;
    this.scene = null;
    this.camera = null;
    this.deck = null;
    this.playerMeshes = new Map();
    this.roomMaterials = new Map();
  }

  async init() {
    if (!this.BABYLON) throw new Error("Babylon.js could not be loaded. Check the internet connection and refresh the page.");
    const B = this.BABYLON;
    this.engine = new B.Engine(this.elements.renderCanvas, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new B.Scene(this.engine);
    this.scene.clearColor = new B.Color4(0.025, 0.055, 0.1, 1);
    this.camera = new B.ArcRotateCamera("shipCamera", -Math.PI / 2, 1.05, 28, new B.Vector3(0, 0, 0), this.scene);
    this.camera.lowerRadiusLimit = 14;
    this.camera.upperRadiusLimit = 38;
    this.camera.lowerBetaLimit = 0.65;
    this.camera.upperBetaLimit = 1.35;
    this.camera.attachControl(this.elements.renderCanvas, true);
    const hemi = new B.HemisphericLight("shipAmbient", new B.Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.78;
    const key = new B.DirectionalLight("shipKey", new B.Vector3(-0.4, -1, -0.2), this.scene);
    key.position = new B.Vector3(0, 14, -8);
    key.intensity = 0.65;
    this.buildShip();
    this.scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type !== B.PointerEventTypes.POINTERPICK || !pointerInfo.pickInfo?.hit || !pointerInfo.pickInfo.pickedMesh?.metadata?.walkable) return;
      const point = pointerInfo.pickInfo.pickedPoint;
      this.handlers.onMapMove(this.xFromWorld(point.x), this.yFromWorld(point.z));
    });
    this.engine.runRenderLoop(() => this.scene.render());
    window.addEventListener("resize", () => this.engine.resize());
  }

  material(name, color, emissive = false) {
    const B = this.BABYLON;
    const material = new B.StandardMaterial(name, this.scene);
    material.diffuseColor = B.Color3.FromHexString(color);
    material.specularColor = new B.Color3(0.08, 0.1, 0.14);
    if (emissive) material.emissiveColor = B.Color3.FromHexString(color).scale(0.35);
    return material;
  }

  buildShip() {
    const B = this.BABYLON;
    const hull = B.MeshBuilder.CreateBox("shipHull", { width: 25, height: 0.45, depth: 18 }, this.scene);
    hull.position.y = -0.28;
    hull.material = this.material("hull", "#15253b");
    this.deck = B.MeshBuilder.CreateGround("shipDeck", { width: 23, height: 16 }, this.scene);
    this.deck.position.y = 0;
    this.deck.material = this.material("deck", "#1c3045");
    this.deck.metadata = { walkable: true };

    for (const [name, room] of Object.entries(ROOM_LAYOUT)) {
      const floor = B.MeshBuilder.CreateBox(`room-${name}`, { width: room.width, height: 0.18, depth: room.depth }, this.scene);
      floor.position.set(room.x, 0.12, room.z);
      floor.material = this.material(`room-${name}-material`, room.color);
      floor.metadata = { walkable: true };
      this.roomMaterials.set(name, floor.material);
      this.addRoomLabel(name, room.x, room.z, room.width);
      this.addRoomWalls(room);
    }

    const corridorMaterial = this.material("corridor-material", "#314a61");
    for (const [x, z, width, depth] of [[0, -2.6, 2.2, 7], [-4.5, -2.6, 5.5, 1.2], [4.5, -2.6, 5.5, 1.2], [0, 3.2, 2.2, 6]]) {
      const corridor = B.MeshBuilder.CreateBox("corridor", { width, height: 0.12, depth }, this.scene);
      corridor.position.set(x, 0.09, z);
      corridor.material = corridorMaterial;
      corridor.metadata = { walkable: true };
    }
  }

  addRoomWalls(room) {
    const B = this.BABYLON;
    const wallMaterial = this.material("wall-material", "#6a7e91", true);
    const wallHeight = 0.75;
    const thickness = 0.12;
    const walls = [
      [room.width, thickness, 0, room.depth / 2], [room.width, thickness, 0, -room.depth / 2],
      [thickness, room.depth, room.width / 2, 0], [thickness, room.depth, -room.width / 2, 0],
    ];
    walls.forEach(([width, depth, offsetX, offsetZ]) => {
      const wall = B.MeshBuilder.CreateBox("room-wall", { width, height: wallHeight, depth }, this.scene);
      wall.position.set(room.x + offsetX, wallHeight / 2, room.z + offsetZ);
      wall.material = wallMaterial;
    });
  }

  addRoomLabel(text, x, z, width) {
    const B = this.BABYLON;
    const texture = new B.DynamicTexture(`label-${text}`, { width: 256, height: 64 }, this.scene, true);
    texture.hasAlpha = true;
    texture.drawText(text.toUpperCase(), null, 42, "bold 26px Arial", "#dff7ff", "transparent", true);
    const material = new B.StandardMaterial(`label-material-${text}`, this.scene);
    material.diffuseTexture = texture;
    material.emissiveColor = new B.Color3(0.22, 0.35, 0.4);
    material.opacityTexture = texture;
    const label = B.MeshBuilder.CreatePlane(`label-${text}`, { width: Math.min(width - 0.4, 4.5), height: 0.65 }, this.scene);
    label.position.set(x, 0.25, z);
    label.rotation.x = Math.PI / 2;
    label.material = material;
  }

  makePlayer(player) {
    const B = this.BABYLON;
    const root = new B.TransformNode(`player-${player.id}`, this.scene);
    const color = this.material(`player-${player.id}-color`, player.color);
    const body = B.MeshBuilder.CreateCylinder(`body-${player.id}`, { height: 1.1, diameter: 0.7, tessellation: 16 }, this.scene);
    body.parent = root; body.position.y = 0.7; body.material = color;
    const head = B.MeshBuilder.CreateSphere(`head-${player.id}`, { diameter: 0.72, segments: 12 }, this.scene);
    head.parent = root; head.position.y = 1.25; head.scaling.y = 0.7; head.material = color;
    const visorMaterial = this.material(`visor-${player.id}`, "#bcebf5", true);
    const visor = B.MeshBuilder.CreateSphere(`visor-${player.id}`, { diameter: 0.4, segments: 12 }, this.scene);
    visor.parent = root; visor.position.set(0, 1.27, -0.32); visor.scaling.set(1.25, 0.65, 0.35); visor.material = visorMaterial;
    const pack = B.MeshBuilder.CreateBox(`pack-${player.id}`, { width: 0.24, height: 0.62, depth: 0.42 }, this.scene);
    pack.parent = root; pack.position.set(0.38, 0.72, 0.12); pack.material = color;
    root.metadata = { playerId: player.id };
    return root;
  }

  updatePlayers(model) {
    const active = model.activePlayer;
    const visibleIds = new Set();
    for (const player of model.state.players) {
      if (!Number.isFinite(player.x) || !Number.isFinite(player.y)) continue;
      visibleIds.add(player.id);
      let root = this.playerMeshes.get(player.id);
      if (!root) { root = this.makePlayer(player); this.playerMeshes.set(player.id, root); }
      root.position.set(this.xToWorld(player.x), 0, this.yToWorld(player.y));
      root.setEnabled(player.alive || player.ghost);
      root.scaling.setAll(player.id === model.activePlayerId ? 1.15 : 0.9);
      root.getChildMeshes().forEach((mesh) => { mesh.visibility = player.ghost ? 0.38 : 1; });
    }
    this.playerMeshes.forEach((root, id) => { if (!visibleIds.has(id)) root.setEnabled(false); });
    if (active && Number.isFinite(active.x) && Number.isFinite(active.y)) this.camera.target = new this.BABYLON.Vector3(this.xToWorld(active.x), 0, this.yToWorld(active.y));
  }

  xToWorld(x) { return (Number(x) / 100) * 20 - 10; }
  yToWorld(y) { return (Number(y) / 100) * 13 - 6.5; }
  xFromWorld(x) { return ((Number(x) + 10) / 20) * 100; }
  yFromWorld(z) { return ((Number(z) + 6.5) / 13) * 100; }

  renderDeveloperModel(model) {
    const panel = this.elements.developerPanel;
    panel.hidden = !model.developerMode;
    if (!model.developerMode || !model.state) return;
    const canvas = this.elements.modelCanvas; const ctx = canvas.getContext("2d"); const width = canvas.width; const height = canvas.height;
    ctx.clearRect(0, 0, width, height); ctx.fillStyle = "#0a1423"; ctx.fillRect(0, 0, width, height);
    Object.entries(ROOM_LAYOUT).forEach(([name, room]) => { const x = ((room.x + 10) / 20) * width - room.width / 20 * width / 2; const y = ((room.z + 6.5) / 13) * height - room.depth / 13 * height / 2; const w = room.width / 20 * width; const h = room.depth / 13 * height; ctx.fillStyle = room.color; ctx.globalAlpha = 0.72; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1; ctx.fillStyle = "#e5f7ff"; ctx.font = "11px Arial"; ctx.fillText(name, x + 5, y + 15); });
    model.state.players.forEach((player) => { if (!Number.isFinite(player.x) || !Number.isFinite(player.y)) return; const x = player.x / 100 * width; const y = player.y / 100 * height; ctx.beginPath(); ctx.fillStyle = player.color; ctx.globalAlpha = player.ghost ? 0.4 : 1; ctx.arc(x, y, player.id === model.activePlayerId ? 7 : 5, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; ctx.fillStyle = "#ffffff"; ctx.font = "10px Arial"; ctx.fillText(`${player.name} • ${player.role}`, x + 8, y + 3); });
    this.elements.modelSnapshot.textContent = JSON.stringify(model.state.players.map((player) => ({ name: player.name, role: player.role, room: player.room, x: player.x, y: player.y, alive: player.alive, ghost: player.ghost })), null, 2);
  }

  render(model) { if (!model.state || !model.rules) return; this.updatePlayers(model); this.renderDeveloperModel(model); this.renderHud(model); this.renderRoster(model); this.renderSelectedPlayer(model); this.renderEvents(model); this.renderBroadcast(model); this.renderMeeting(model); this.renderHeader(model); this.renderLegend(model); }

  renderHud(model) {
    const player = model.activePlayer; const role = model.rules.roles.find((item) => item.id === player.role); const percent = player.tasks.length ? Math.round(player.completedTaskIds.length / player.tasks.length * 100) : 0; const task = model.currentTask;
    this.elements.mapPlayerStatus.textContent = `${player.name} • ${role?.label || "Crewmate"}`; this.elements.mapTaskStatus.textContent = `Tasks ${player.completedTaskIds.length}/${player.tasks.length}`; this.elements.mapTaskFill.style.width = `${percent}%`; this.elements.taskMeter.setAttribute("aria-valuenow", String(percent)); this.elements.mapLocation.textContent = player.inVent ? "Vent network" : player.ghost ? "Ghost view" : player.room;
    this.elements.mapTaskButton.disabled = !task || player.ghost || !player.alive || Boolean(model.state.meeting); this.elements.mapTaskButton.textContent = task ? (player.room === task.room ? "Do task" : `Go to ${task.room}`) : "Tasks done"; this.elements.mapEmergencyButton.disabled = !player.alive || player.ghost || player.inVent || Boolean(model.state.meeting);
    this.elements.sabotageAlert.hidden = !model.state.sabotage; this.elements.sabotageAlert.textContent = model.state.sabotage ? `⚠ ${model.state.sabotage.label} • repair in ${model.state.sabotage.room}` : "";
  }

  renderRoster(model) {
    this.elements.roster.innerHTML = "";
    model.state.players.forEach((player) => { const card = document.createElement("button"); card.type = "button"; card.className = `roster-card${player.id === model.activePlayerId ? " selected" : ""}`; card.style.setProperty("--player-color", player.color); const status = player.id === model.activePlayerId ? (player.inVent ? "In vent network" : player.ghost ? "Ghost" : player.room) : player.ghost ? "Ghost" : player.nearby ? "Nearby" : model.developerMode && player.room ? player.room : "Location hidden"; card.innerHTML = `<span class="roster-top"><span class="color-dot"></span><span class="roster-name">${player.name}</span></span><span class="roster-role">${model.developerMode ? player.role : "Crewmate"}</span><span class="roster-status">${status}</span>`; card.addEventListener("click", () => this.handlers.onSelectPlayer(player.id)); this.elements.roster.append(card); });
  }

  renderSelectedPlayer(model) {
    const player = model.activePlayer; const role = model.rules.roles.find((item) => item.id === player.role); const tasks = player.tasks.map((task) => `<span class="task-item${model.isTaskDone(player, task) ? " done" : ""}"><span>${model.isTaskDone(player, task) ? "✓" : "○"} ${task.name}</span><span class="task-room">${task.room}</span></span>`).join("");
    this.elements.selectedPlayer.innerHTML = `<div class="selected-head"><div class="selected-avatar" style="--player-color:${player.color}">${player.name[0]}</div><div><div class="selected-name">${player.name}</div><div class="selected-meta">${player.inVent ? "Inside vent network" : player.ghost ? "Ghost" : `${player.room} • ${player.alive ? "Alive" : "Out"}`}</div></div></div><span class="role-chip" style="--player-color:${player.color}">${role?.label || "Private role"}</span><p class="role-rule">${role?.rule || "Only this player can see their role."}</p><div class="task-progress"><strong>${player.completedTaskIds.length}/${player.tasks.length} tasks</strong><div class="task-list">${tasks}</div></div>`;
    this.renderActionControls(model, player);
  }

  renderActionControls(model, player) {
    this.elements.actionControls.innerHTML = "";
    if (model.state.status !== "playing") { this.elements.actionControls.innerHTML = `<p class="role-rule">The round is over. Start a new round to play again.</p>`; return; }
    if (model.state.meeting) { this.elements.actionControls.innerHTML = `<p class="role-rule">A meeting is active. Cast your vote above.</p>`; return; }
    if (player.ghost) { this.elements.actionControls.innerHTML = `<button class="button button-primary" data-action="ghost" type="button">Send spectral ping</button>`; this.bindActionButtons(); return; }
    if (player.inVent) { const choices = model.rules.vents.filter((vent) => vent.id !== player.ventId).map((vent) => `<option value="${vent.id}">${vent.label}</option>`).join(""); this.elements.actionControls.innerHTML = `<div class="vent-status">You are hidden in the vent network.</div><div class="action-row"><label class="control-label">Travel to<select class="select-input" data-vent-select>${choices}</select></label><button class="button" data-action="vent-travel" type="button">Travel</button></div><button class="button button-primary" data-action="vent-exit" type="button">Come out here</button>`; this.bindActionButtons(); return; }
    const task = model.currentTask; this.elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button button-primary" data-action="task" type="button" ${task ? "" : "disabled"}>${task ? (player.room === task.room ? `Finish ${task.name}` : `Go to ${task.room} for task`) : "All tasks done"}</button>`);
    if (["engineer", "killer"].includes(player.role)) this.elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button" data-action="vent-enter" type="button">Enter nearby vent</button>`);
    if (player.role === "killer") this.elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button sabotage-button" data-action="sabotage" type="button" ${model.state.sabotage ? "disabled" : ""}>${model.state.sabotage ? "Ship problem active" : "Trigger reactor sabotage"}</button>`);
    if (model.state.sabotage && player.role !== "killer") this.elements.actionControls.insertAdjacentHTML("beforeend", player.room === model.state.sabotage.room ? `<button class="button repair-button" data-action="repair" type="button">Repair reactor power</button>` : `<p class="sabotage-note">Ship problem active. Go to ${model.state.sabotage.room} to repair it.</p>`);
    if (player.role === "killer") this.elements.actionControls.append(this.targetControl("Choose someone to eliminate", model.state.players.filter((candidate) => candidate.alive && !candidate.ghost && candidate.id !== player.id), "eliminate", "Eliminate"));
    if (player.role === "police") this.elements.actionControls.append(this.targetControl("Choose a suspect to eject", model.state.players.filter((candidate) => candidate.alive && !candidate.ghost && candidate.id !== player.id), "eject", "Eject"));
    if (player.role === "healer") { const control = this.targetControl("Choose a ghost to revive", model.state.players.filter((candidate) => candidate.ghost), "revive", "Revive"); if (model.state.healerUsed) control.querySelector("button").disabled = true; this.elements.actionControls.append(control); }
    const bodies = model.state.players.filter((candidate) => candidate.ghost && candidate.room === player.room && !model.state.reportedBodyIds.includes(candidate.id)); if (bodies.length) this.elements.actionControls.append(this.targetControl("Report a body here", bodies, "report", "Report"));
    this.elements.actionControls.insertAdjacentHTML("beforeend", `<button class="button emergency-button" data-action="emergency" type="button">Press emergency button</button><div class="movement-panel"><div class="movement-label">Move with arrow keys, WASD, or these buttons</div><div class="direction-pad"><span></span><button class="button direction-button" data-move-dx="0" data-move-dy="-5" type="button">▲</button><span></span><button class="button direction-button" data-move-dx="-5" data-move-dy="0" type="button">◀</button><button class="button direction-button" data-move-dx="0" data-move-dy="5" type="button">▼</button><button class="button direction-button" data-move-dx="5" data-move-dy="0" type="button">▶</button></div></div>`);
    this.bindActionButtons();
  }

  targetControl(label, targets, action, text) { const wrapper = document.createElement("div"); wrapper.className = "action-row"; const options = targets.length ? targets.map((target) => `<option value="${target.id}">${target.name}</option>`).join("") : `<option value="">No available target</option>`; wrapper.innerHTML = `<label class="control-label">${label}<select class="select-input" data-target-select ${targets.length ? "" : "disabled"}>${options}</select></label><button class="button" data-action="${action}" type="button" ${targets.length ? "" : "disabled"}>${text}</button>`; return wrapper; }
  bindActionButtons() { this.elements.actionControls.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => { const row = button.closest(".action-row"); this.handlers.onAction({ type: button.dataset.action, actorId: this.handlers.activePlayerId(), targetId: row?.querySelector("[data-target-select]")?.value, bodyId: row?.querySelector("[data-target-select]")?.value, ventId: row?.querySelector("[data-vent-select]")?.value, viewerId: this.handlers.activePlayerId() }); })); this.elements.actionControls.querySelectorAll("[data-move-dx]").forEach((button) => button.addEventListener("click", () => this.handlers.onAction({ type: "move", actorId: this.handlers.activePlayerId(), dx: Number(button.dataset.moveDx), dy: Number(button.dataset.moveDy) }))); }

  renderEvents(model) { this.elements.eventFeed.innerHTML = model.state.events.slice(0, 9).map((item) => `<div class="event-item">${item.text}<span class="event-time">${new Date(item.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span></div>`).join(""); }
  renderBroadcast(model) { const latest = model.state.broadcasts[model.state.broadcasts.length - 1]; this.elements.broadcastMessage.textContent = latest?.message || "Ship AI is waiting for an event."; this.elements.broadcastSource.textContent = latest?.source || "Local"; this.elements.broadcastError.textContent = latest?.errorMessage ? `AI note: ${latest.errorMessage}` : ""; }
  renderMeeting(model) { const meeting = model.state.meeting; if (!meeting) { this.elements.meetingPanel.hidden = true; return; } this.elements.meetingPanel.hidden = false; const player = model.activePlayer; const living = model.state.players.filter((candidate) => candidate.alive && !candidate.ghost); const existing = meeting.votes[player.id]; this.elements.meetingCount.textContent = `${Object.keys(meeting.votes).length}/${meeting.eligiblePlayerIds.length} votes`; this.elements.meetingReason.textContent = meeting.reason === "report" ? "A body was reported. Vote for a player or skip." : "Emergency meeting. Talk it out, then vote."; if (!player.alive || player.ghost || !meeting.eligiblePlayerIds.includes(player.id)) this.elements.meetingControls.innerHTML = `<p class="role-rule">${player.name} cannot vote.</p>`; else { const buttons = living.map((target) => `<button class="button vote-button${existing === target.id ? " selected-vote" : ""}" data-vote="${target.id}" type="button">Eject ${target.name}</button>`).join(""); this.elements.meetingControls.innerHTML = `<p class="role-rule">Voting as <strong>${player.name}</strong>. Roles stay private.</p><div class="vote-buttons"><button class="button vote-button${existing === "skip" ? " selected-vote" : ""}" data-vote="skip" type="button">Skip vote</button>${buttons}</div><button class="button button-primary resolve-button" data-resolve-meeting type="button">Resolve votes</button>`; this.elements.meetingControls.querySelectorAll("[data-vote]").forEach((button) => button.addEventListener("click", () => this.handlers.onAction({ type: "vote", actorId: this.handlers.activePlayerId(), choice: button.dataset.vote }))); this.elements.meetingControls.querySelector("[data-resolve-meeting]").addEventListener("click", () => this.handlers.onAction({ type: "resolve-meeting", actorId: this.handlers.activePlayerId() })); } const tally = {}; Object.values(meeting.votes).forEach((choice) => { tally[choice] = (tally[choice] || 0) + 1; }); this.elements.meetingTally.innerHTML = Object.entries(tally).map(([choice, count]) => `<span class="vote-tally"><strong>${choice === "skip" ? "Skip" : model.state.players.find((candidate) => candidate.id === choice)?.name || "Unknown"}</strong><span>${count}</span></span>`).join("") || "No votes yet."; }
  renderHeader(model) { this.elements.roundStatus.textContent = model.state.winner ? `${model.state.winner[0].toUpperCase()}${model.state.winner.slice(1)} win` : "Round in progress"; this.elements.winnerBanner.textContent = model.state.winner ? `${model.state.winner} win this round!` : ""; }
  renderLegend(model) { this.elements.roleLegend.innerHTML = model.rules.roles.map((role) => `<div class="legend-item"><span class="legend-name" style="--role-color:${role.color}">${role.label}</span><span class="legend-rule">${role.rule}</span></div>`).join(""); }
  setError(message) { this.elements.broadcastError.textContent = message; }
}

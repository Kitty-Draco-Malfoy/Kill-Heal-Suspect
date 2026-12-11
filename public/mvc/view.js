const ROOM_LAYOUT = {
  Bridge: { x: -6, z: -3.9, width: 5, depth: 4, color: "#315a77" },
  Medbay: { x: 6, z: -3.9, width: 5, depth: 4, color: "#386c70" },
  Cafeteria: { x: 0, z: 0, width: 6, depth: 5, color: "#695a43" },
  Reactor: { x: -6, z: 3.9, width: 5, depth: 4, color: "#643c55" },
  "Engine Room": { x: 6, z: 3.9, width: 5, depth: 4, color: "#435878" },
};

const CORRIDOR_LAYOUT = [
  { x: 0, z: -3.4, width: 15.5, depth: 1.65 }, { x: 0, z: 0, width: 15.5, depth: 1.65 }, { x: 0, z: 3.4, width: 15.5, depth: 1.65 },
  { x: -6.2, z: 0, width: 1.65, depth: 10.2 }, { x: 0, z: 0, width: 1.65, depth: 10.2 }, { x: 6.2, z: 0, width: 1.65, depth: 10.2 },
];

export class ShipView {
  constructor(elements, handlers) {
    this.elements = elements;
    this.handlers = handlers;
    this.BABYLON = globalThis.BABYLON;
    this.engine = null;
    this.scene = null;
    this.camera = null;
    this.deck = null;
    this.cameraFollowTarget = null;
    this.playerMeshes = new Map();
    this.roomMaterials = new Map();
  }

  async init() {
    if (!this.BABYLON) throw new Error("Babylon.js could not be loaded. Check the internet connection and refresh the page.");
    const B = this.BABYLON;
    this.engine = new B.Engine(this.elements.renderCanvas, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new B.Scene(this.engine);
    this.scene.clearColor = new B.Color4(0.025, 0.055, 0.1, 1);
    this.camera = new B.FreeCamera("shipCamera", new B.Vector3(0, 20, 0), this.scene);
    this.camera.mode = B.Camera.ORTHOGRAPHIC_CAMERA;
    this.camera.rotation.set(Math.PI / 2, 0, 0);
    this.resizeCamera();
    this.camera.inputs.clear();
    this.camera.detachControl();
    const hemi = new B.HemisphericLight("shipAmbient", new B.Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.78;
    const key = new B.DirectionalLight("shipKey", new B.Vector3(-0.4, -1, -0.2), this.scene);
    key.position = new B.Vector3(0, 14, -8);
    key.intensity = 0.65;
    this.buildShip();
    this.scene.onBeforeRenderObservable.add(() => this.smoothScene());
    this.scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type !== B.PointerEventTypes.POINTERPICK || !pointerInfo.pickInfo?.hit || !pointerInfo.pickInfo.pickedMesh?.metadata?.walkable) return;
      const point = pointerInfo.pickInfo.pickedPoint;
      this.handlers.onMapMove(this.xFromWorld(point.x), this.yFromWorld(point.z));
    });
    this.engine.runRenderLoop(() => this.scene.render());
    window.addEventListener("resize", () => { this.engine.resize(); this.resizeCamera(); });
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
    this.deck.metadata = { walkable: false };

    for (const [name, room] of Object.entries(ROOM_LAYOUT)) {
      const floor = B.MeshBuilder.CreateBox(`room-${name}`, { width: room.width, height: 0.18, depth: room.depth }, this.scene);
      floor.position.set(room.x, 0.12, room.z);
      floor.material = this.material(`room-${name}-material`, room.color);
      floor.metadata = { walkable: true };
      this.roomMaterials.set(name, floor.material);
      this.addRoomLabel(name, room.x, room.z, room.width);
      this.addRoomWalls(room);
    }
    this.buildCorridors();
    this.addRoomLabel("Corridors", 0, -1.9, 3.6);
    this.addRoomDetails();
  }

  resizeCamera() {
    if (!this.camera) return;
    const aspect = Math.max(1, this.elements.renderCanvas.clientWidth / Math.max(1, this.elements.renderCanvas.clientHeight));
    const viewHeight = 8.2;
    this.camera.orthoTop = viewHeight / 2; this.camera.orthoBottom = -viewHeight / 2;
    this.camera.orthoLeft = -(viewHeight * aspect) / 2; this.camera.orthoRight = (viewHeight * aspect) / 2;
  }

  buildCorridors() {
    const B = this.BABYLON;
    const corridorMaterial = this.material("corridor-material", "#2e4d67");
    const edgeMaterial = this.material("corridor-edge-material", "#71a1b8", true);
    CORRIDOR_LAYOUT.forEach((segment, index) => {
      const floor = B.MeshBuilder.CreateBox(`corridor-floor-${index}`, { width: segment.width, height: 0.14, depth: segment.depth }, this.scene);
      floor.position.set(segment.x, 0.1, segment.z); floor.material = corridorMaterial; floor.metadata = { walkable: true, corridor: true };
      const horizontal = segment.width > segment.depth;
      const edgeSize = 0.08;
      const edgeOffsets = horizontal ? [[0, -segment.depth / 2], [0, segment.depth / 2]] : [[-segment.width / 2, 0], [segment.width / 2, 0]];
      edgeOffsets.forEach(([offsetX, offsetZ], edgeIndex) => {
        const edge = B.MeshBuilder.CreateBox(`corridor-rail-${index}-${edgeIndex}`, { width: horizontal ? segment.width : edgeSize, height: 0.32, depth: horizontal ? edgeSize : segment.depth }, this.scene);
        edge.position.set(segment.x + offsetX, 0.25, segment.z + offsetZ); edge.material = edgeMaterial;
      });
    });
  }

  detailBox(name, x, z, width, depth, color, height = 0.12, y = 0.22) {
    const B = this.BABYLON;
    const mesh = B.MeshBuilder.CreateBox(name, { width, height, depth }, this.scene);
    mesh.position.set(x, y, z); mesh.material = this.material(`${name}-material`, color); mesh.metadata = { decor: true }; return mesh;
  }

  detailCylinder(name, x, z, diameter, color, height = 0.12, y = 0.24) {
    const B = this.BABYLON;
    const mesh = B.MeshBuilder.CreateCylinder(name, { diameter, height, tessellation: 16 }, this.scene);
    mesh.position.set(x, y, z); mesh.material = this.material(`${name}-material`, color); mesh.metadata = { decor: true }; return mesh;
  }

  addRoomDetails() {
    const B = this.BABYLON;
    // Bridge: navigation consoles, seats, and a radar screen.
    [-6.9, -6, -5.1].forEach((x, index) => { this.detailBox(`bridge-console-${index}`, x, -4.7, 0.68, 0.38, "#102238", 0.22, 0.36); this.detailBox(`bridge-screen-${index}`, x, -4.48, 0.42, 0.04, "#65d7e8", 0.03, 0.5); });
    this.detailCylinder("bridge-radar", -6, -2.95, 1.05, "#263b56", 0.18, 0.3); this.detailCylinder("bridge-radar-glow", -6, -2.95, 0.72, "#59d7d0", 0.03, 0.42);
    // Medbay: two beds and a scanner station.
    [-4.95, -3.05].forEach((z, index) => { this.detailBox(`medbay-bed-${index}`, 6, z, 1.7, 0.72, "#dfe9ed", 0.18, 0.32); this.detailBox(`medbay-pillow-${index}`, 6, z - 0.22, 0.72, 0.2, "#86b6c7", 0.08, 0.44); });
    this.detailCylinder("medbay-scanner", 7.15, -3.9, 1.1, "#1e3d55", 0.16, 0.3); this.detailCylinder("medbay-scanner-ring", 7.15, -3.9, 0.78, "#75f2da", 0.04, 0.42);
    // Cafeteria: round tables, seats, trays, and a serving counter.
    [[-1.45, -0.85], [1.35, -0.85], [-1.45, 1.05], [1.35, 1.05]].forEach(([x, z], index) => { this.detailCylinder(`cafeteria-table-${index}`, x, z, 1.1, "#3f2f29", 0.16, 0.32); [[-0.62, 0], [0.62, 0], [0, -0.62], [0, 0.62]].forEach(([dx, dz], seatIndex) => this.detailCylinder(`cafeteria-seat-${index}-${seatIndex}`, x + dx, z + dz, 0.22, "#c8a878", 0.14, 0.25)); });
    this.detailBox("cafeteria-counter", 0, 2.05, 4.2, 0.34, "#c19a64", 0.2, 0.35); this.detailBox("garbage-station", 2.05, 1.1, 0.45, 0.7, "#8b98a0", 0.42, 0.45);
    // Reactor: a glowing core, warning panels, and pipe markers.
    this.detailCylinder("reactor-core", -6, 3.9, 1.55, "#752f5d", 0.3, 0.36); this.detailCylinder("reactor-core-light", -6, 3.9, 1.05, "#ff557d", 0.06, 0.55);
    [-7.8, -4.2].forEach((x, index) => { this.detailBox(`reactor-panel-${index}`, x, 3.15, 0.7, 0.25, "#d4a63f", 0.18, 0.33); this.detailBox(`reactor-pipe-${index}`, x, 4.75, 0.22, 1.15, "#8ba6bb", 0.2, 0.35); });
    // Engine room: fuel tanks, pipes, and a large engine block.
    this.detailBox("engine-block", 6, 3.9, 2.25, 1.2, "#263d5e", 0.32, 0.38); this.detailBox("engine-glow", 6, 3.9, 1.2, 0.18, "#5bdbff", 0.04, 0.58);
    [5.05, 6, 6.95].forEach((x, index) => { this.detailCylinder(`fuel-tank-${index}`, x, 4.95, 0.55, "#8193a6", 0.28, 0.4); this.detailBox(`fuel-level-${index}`, x, 4.62, 0.12, 0.35, "#f2bf4e", 0.04, 0.57); });
    // Corridors: crates, doors, and colored wire panels.
    this.detailBox("corridor-crate-a", -1.35, -2.75, 0.7, 0.7, "#8b6f51", 0.42, 0.38); this.detailBox("corridor-crate-b", 1.25, 3.45, 0.75, 0.58, "#5d7992", 0.35, 0.34);
    ["#e85d75", "#59d7d0", "#f2bf4e", "#73a7ff"].forEach((color, index) => this.detailBox(`wire-panel-${index}`, -0.8 + index * 0.5, -3.3, 0.26, 0.12, color, 0.05, 0.48));
  }

  addRoomWalls(room) {
    const B = this.BABYLON;
    const wallMaterial = this.material("wall-material", "#6a7e91", true);
    const wallHeight = 0.75;
    const thickness = 0.12;
    const doors = {
      Bridge: { bottom: 1.5 }, Medbay: { bottom: 1.5 }, Reactor: { top: 1.5 }, "Engine Room": { top: 1.5 },
      Cafeteria: { top: 1.25, bottom: 1.25, left: 1.25, right: 1.25 },
    }[Object.entries(ROOM_LAYOUT).find(([name, value]) => value === room)?.[0]] || {};
    const addHorizontal = (side, gap) => {
      const z = room.z + (side === "top" ? -room.depth / 2 : room.depth / 2);
      if (!gap) {
        const wall = B.MeshBuilder.CreateBox("room-wall", { width: room.width, height: wallHeight, depth: thickness }, this.scene);
        wall.position.set(room.x, wallHeight / 2, z); wall.material = wallMaterial; return;
      }
      const segmentWidth = (room.width - gap) / 2;
      [-1, 1].forEach((direction) => {
        const wall = B.MeshBuilder.CreateBox("room-wall", { width: segmentWidth, height: wallHeight, depth: thickness }, this.scene);
        wall.position.set(room.x + direction * (gap / 2 + segmentWidth / 2), wallHeight / 2, z); wall.material = wallMaterial;
      });
    };
    const addVertical = (side, gap) => {
      const x = room.x + (side === "left" ? -room.width / 2 : room.width / 2);
      if (!gap) {
        const wall = B.MeshBuilder.CreateBox("room-wall", { width: thickness, height: wallHeight, depth: room.depth }, this.scene);
        wall.position.set(x, wallHeight / 2, room.z); wall.material = wallMaterial; return;
      }
      const segmentDepth = (room.depth - gap) / 2;
      [-1, 1].forEach((direction) => {
        const wall = B.MeshBuilder.CreateBox("room-wall", { width: thickness, height: wallHeight, depth: segmentDepth }, this.scene);
        wall.position.set(x, wallHeight / 2, room.z + direction * (gap / 2 + segmentDepth / 2)); wall.material = wallMaterial;
      });
    };
    addHorizontal("top", doors.top); addHorizontal("bottom", doors.bottom); addVertical("left", doors.left); addVertical("right", doors.right);
  }

  addRoomLabel(text, x, z, width) {
    const B = this.BABYLON;
    const texture = new B.DynamicTexture(`label-${text}`, { width: 256, height: 64 }, this.scene, true);
    texture.hasAlpha = true;
    texture.drawText(text.toUpperCase(), 128, 42, "bold 26px Arial", "#dff7ff", "transparent", true);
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
    const body = B.MeshBuilder.CreateCylinder(`body-${player.id}`, { height: 0.22, diameter: 0.82, tessellation: 16 }, this.scene);
    body.parent = root; body.position.y = 0.3; body.material = color;
    const head = B.MeshBuilder.CreateSphere(`head-${player.id}`, { diameter: 0.7, segments: 12 }, this.scene);
    head.parent = root; head.position.y = 0.45; head.scaling.y = 0.34; head.material = color;
    const visorMaterial = this.material(`visor-${player.id}`, "#bcebf5", true);
    const visor = B.MeshBuilder.CreateSphere(`visor-${player.id}`, { diameter: 0.4, segments: 12 }, this.scene);
    visor.parent = root; visor.position.set(0, 0.46, -0.3); visor.scaling.set(1.25, 0.35, 0.35); visor.material = visorMaterial;
    const pack = B.MeshBuilder.CreateBox(`pack-${player.id}`, { width: 0.22, height: 0.24, depth: 0.34 }, this.scene);
    pack.parent = root; pack.position.set(0.38, 0.3, 0.12); pack.material = color;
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
      const target = new this.BABYLON.Vector3(this.xToWorld(player.x), 0, this.yToWorld(player.y));
      root.metadata.targetPosition = target;
      if (!root.metadata.initialized) { root.position.copyFrom(target); root.metadata.initialized = true; }
      root.setEnabled(player.alive || player.ghost);
      root.scaling.setAll(player.id === model.activePlayerId ? 1.15 : 0.9);
      root.rotation.y = Number(player.heading || 0);
      root.getChildMeshes().forEach((mesh) => { mesh.visibility = player.ghost ? 0.38 : 1; });
    }
    this.playerMeshes.forEach((root, id) => { if (!visibleIds.has(id)) root.setEnabled(false); });
    if (active && Number.isFinite(active.x) && Number.isFinite(active.y)) this.cameraFollowTarget = new this.BABYLON.Vector3(this.xToWorld(active.x), 0, this.yToWorld(active.y));
  }

  smoothScene() {
    const B = this.BABYLON;
    this.playerMeshes.forEach((root) => {
      if (root.isEnabled() && root.metadata.targetPosition) root.position = B.Vector3.Lerp(root.position, root.metadata.targetPosition, 0.28);
    });
    if (this.cameraFollowTarget) {
      this.camera.position.x += (this.cameraFollowTarget.x - this.camera.position.x) * 0.2;
      this.camera.position.z += (this.cameraFollowTarget.z - this.camera.position.z) * 0.2;
      this.camera.position.y = 20;
      this.camera.rotation.set(Math.PI / 2, 0, 0);
    }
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

  render(model) { if (!model.state || !model.rules) return; this.renderScreens(model); this.updatePlayers(model); this.renderDeveloperModel(model); this.renderHud(model); this.renderRoster(model); this.renderSelectedPlayer(model); this.renderEvents(model); this.renderBroadcast(model); this.renderMeeting(model); this.renderHeader(model); this.renderLegend(model); }

  renderScreens(model) {
    const player = model.activePlayer;
    this.elements.startScreen.hidden = model.phase !== "start";
    this.elements.roleRevealScreen.hidden = model.phase !== "reveal";
    this.elements.gameOverScreen.hidden = model.phase !== "gameover";
    if (player) {
      this.elements.assignedPlayerName.textContent = player.name;
      this.elements.revealPlayerName.textContent = player.name;
    }
    const role = player && model.rules.roles.find((item) => item.id === player.role);
    this.elements.roleRevealPending.hidden = model.roleRevealed;
    this.elements.roleRevealDetails.hidden = !model.roleRevealed;
    this.elements.revealRoleButton.hidden = model.roleRevealed;
    this.elements.enterGameButton.hidden = !model.roleRevealed;
    if (role) { this.elements.revealRoleName.textContent = role.label; this.elements.revealRoleName.style.setProperty("--role-color", role.color); this.elements.revealRoleRule.textContent = role.rule; }
    if (model.state.winner) {
      const winner = model.state.winner === "innocents" ? "The crew wins" : "The killers win";
      this.elements.gameOverTitle.textContent = winner;
      this.elements.gameOverMessage.textContent = model.state.events.find((event) => event.type === "win")?.text || "The round is complete.";
    }
  }

  renderHud(model) {
    const player = model.activePlayer; const role = model.rules.roles.find((item) => item.id === player.role); const percent = player.tasks.length ? Math.round(player.completedTaskIds.length / player.tasks.length * 100) : 0; const task = model.currentTask;
    this.elements.mapPlayerStatus.textContent = `${player.name} • ${role?.label || "Crewmate"}`; this.elements.mapTaskStatus.textContent = `Tasks ${player.completedTaskIds.length}/${player.tasks.length}`; this.elements.mapTaskFill.style.width = `${percent}%`; this.elements.taskMeter.setAttribute("aria-valuenow", String(percent)); this.elements.mapLocation.textContent = player.inVent ? "Vent network" : player.ghost ? "Ghost view" : player.room;
    this.elements.mapTaskButton.disabled = !task || player.ghost || !player.alive || Boolean(model.state.meeting); this.elements.mapTaskButton.textContent = !task ? "Tasks done" : player.room !== task.room ? `Go to ${task.room}` : model.taskIsActive ? `Interact (${model.taskProgress}/${task.steps})` : "Start task"; this.elements.mapEmergencyButton.disabled = !player.alive || player.ghost || player.inVent || Boolean(model.state.meeting);
    this.elements.sabotageAlert.hidden = !model.state.sabotage; this.elements.sabotageAlert.textContent = model.state.sabotage ? `⚠ ${model.state.sabotage.label} • repair in ${model.state.sabotage.room}` : "";
  }

  renderRoster(model) {
    this.elements.roster.innerHTML = "";
    model.state.players.forEach((player) => { const card = document.createElement("div"); card.className = `roster-card${player.id === model.activePlayerId ? " selected" : ""}`; card.style.setProperty("--player-color", player.color); const status = player.id === model.activePlayerId ? (player.inVent ? "In vent network" : player.ghost ? "Ghost" : player.room) : player.ghost ? "Ghost" : player.nearby ? "Nearby" : model.developerMode && player.room ? player.room : "Location hidden"; const visibleRole = model.developerMode || (player.id === model.activePlayerId && model.roleRevealed); card.innerHTML = `<span class="roster-top"><span class="color-dot"></span><span class="roster-name">${player.name}</span></span><span class="roster-role">${visibleRole ? player.role : "Crewmate"}</span><span class="roster-status">${status}</span>`; this.elements.roster.append(card); });
  }

  renderSelectedPlayer(model) {
    const player = model.activePlayer; const role = model.roleRevealed || model.developerMode ? model.rules.roles.find((item) => item.id === player.role) : null; const tasks = player.tasks.map((task) => `<span class="task-item${model.isTaskDone(player, task) ? " done" : ""}"><span>${model.isTaskDone(player, task) ? "✓" : "○"} ${task.name}</span><span class="task-room">${task.room}</span></span>`).join("");
    this.elements.selectedPlayer.innerHTML = `<div class="selected-head"><div class="selected-avatar" style="--player-color:${player.color}">${player.name[0]}</div><div><div class="selected-name">${player.name}</div><div class="selected-meta">${player.inVent ? "Inside vent network" : player.ghost ? "Ghost" : `${player.room} • ${player.alive ? "Alive" : "Out"}`}</div></div></div><span class="role-chip" style="--player-color:${player.color}">${role?.label || "Role hidden"}</span><p class="role-rule">${role?.rule || "Reveal your assignment before entering the ship."}</p><div class="task-progress"><strong>${player.completedTaskIds.length}/${player.tasks.length} tasks</strong><div class="task-list">${tasks}</div></div>`;
    this.renderActionControls(model, player);
  }

  renderActionControls(model, player) {
    this.elements.actionControls.innerHTML = "";
    if (model.state.status !== "playing") { this.elements.actionControls.innerHTML = `<p class="role-rule">The round is over. Start a new round to play again.</p>`; return; }
    if (model.state.meeting) { this.elements.actionControls.innerHTML = `<p class="role-rule">A meeting is active. Cast your vote above.</p>`; return; }
    if (player.ghost) { this.elements.actionControls.innerHTML = `<button class="button button-primary" data-action="ghost" type="button">Send spectral ping</button>`; this.bindActionButtons(); return; }
    if (player.inVent) { const choices = model.rules.vents.filter((vent) => vent.id !== player.ventId).map((vent) => `<option value="${vent.id}">${vent.label}</option>`).join(""); this.elements.actionControls.innerHTML = `<div class="vent-status">You are hidden in the vent network.</div><div class="action-row"><label class="control-label">Travel to<select class="select-input" data-vent-select>${choices}</select></label><button class="button" data-action="vent-travel" type="button">Travel</button></div><button class="button button-primary" data-action="vent-exit" type="button">Come out here</button>`; this.bindActionButtons(); return; }
    const task = model.currentTask;
    if (task) {
      if (player.room !== task.room) this.elements.actionControls.insertAdjacentHTML("beforeend", `<div class="task-station task-away"><div class="station-kicker">TASK LOCATION</div><strong>${task.name}</strong><p>Move from ${player.room} to ${task.room}. The station will only respond when you are there.</p></div>`);
      else if (model.taskIsActive) this.elements.actionControls.insertAdjacentHTML("beforeend", `<div class="task-station"><div class="station-kicker">INTERACTIVE STATION</div><strong>${task.name}</strong><p>${task.interaction}. Work carefully: this task takes ${task.steps} interactions.</p><div class="station-visual station-${task.kind}">${this.taskVisual(task, model.taskProgress)}</div><div class="station-progress"><span style="width:${model.taskProgress / task.steps * 100}%"></span></div><button class="button button-primary" data-action="task-interact" data-interaction="${task.kind}" type="button">Interact with station (${model.taskProgress}/${task.steps})</button></div>`);
      else this.elements.actionControls.insertAdjacentHTML("beforeend", `<div class="task-station"><div class="station-kicker">TASK STATION</div><strong>${task.name}</strong><p>${task.interaction}. You must stay in ${task.room} while you work.</p><button class="button button-primary" data-action="start-task" type="button">Start task</button></div>`);
    } else this.elements.actionControls.insertAdjacentHTML("beforeend", `<p class="role-rule">All tasks done.</p>`);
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
  taskVisual(task, progress) {
    const remaining = task.steps - progress;
    if (task.kind === "wires") return ["#e85d75", "#59d7d0", "#f2bf4e", "#73a7ff"].map((color, index) => `<span class="wire-node" style="--wire-color:${color};opacity:${index < progress ? 1 : 0.32}"></span>`).join("");
    if (task.kind === "fuel") return `<span class="fuel-tank"><i style="height:${Math.min(100, progress / task.steps * 100)}%"></i></span><span class="fuel-tank"><i style="height:${Math.min(100, Math.max(0, progress - 2) / Math.max(1, task.steps - 2) * 100)}%"></i></span><span class="fuel-tank"><i style="height:${Math.min(100, Math.max(0, progress - 4) / Math.max(1, task.steps - 4) * 100)}%"></i></span>`;
    if (task.kind === "memory") return ["▲", "●", "■", "◆"].map((symbol, index) => `<span class="memory-key" style="opacity:${index <= progress % 4 ? 1 : 0.35}">${symbol}</span>`).join("");
    return `<span class="station-screen">${remaining} ${remaining === 1 ? "step" : "steps"} remaining</span>`;
  }

  bindActionButtons() { this.elements.actionControls.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => { const row = button.closest(".action-row"); this.handlers.onAction({ type: button.dataset.action, actorId: this.handlers.activePlayerId(), targetId: row?.querySelector("[data-target-select]")?.value, bodyId: row?.querySelector("[data-target-select]")?.value, ventId: row?.querySelector("[data-vent-select]")?.value, room: button.dataset.room, interaction: button.dataset.interaction, viewerId: this.handlers.activePlayerId() }); })); this.elements.actionControls.querySelectorAll("[data-move-dx]").forEach((button) => button.addEventListener("click", () => this.handlers.onAction({ type: "move", actorId: this.handlers.activePlayerId(), dx: Number(button.dataset.moveDx), dy: Number(button.dataset.moveDy) }))); }

  renderEvents(model) { this.elements.eventFeed.innerHTML = model.state.events.slice(0, 9).map((item) => `<div class="event-item">${item.text}<span class="event-time">${new Date(item.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span></div>`).join(""); }
  renderBroadcast(model) { const latest = model.state.broadcasts[model.state.broadcasts.length - 1]; this.elements.broadcastMessage.textContent = latest?.message || "Ship AI is waiting for an event."; this.elements.broadcastSource.textContent = latest?.source || "Local"; this.elements.broadcastError.textContent = latest?.errorMessage ? `AI note: ${latest.errorMessage}` : ""; }
  renderMeeting(model) { const meeting = model.state.meeting; if (!meeting) { this.elements.meetingPanel.hidden = true; return; } this.elements.meetingPanel.hidden = false; const player = model.activePlayer; const living = model.state.players.filter((candidate) => candidate.alive && !candidate.ghost); const existing = meeting.votes[player.id]; this.elements.meetingCount.textContent = `${Object.keys(meeting.votes).length}/${meeting.eligiblePlayerIds.length} votes`; this.elements.meetingReason.textContent = meeting.reason === "report" ? "A body was reported. Vote for a player or skip." : "Emergency meeting. Talk it out, then vote."; if (!player.alive || player.ghost || !meeting.eligiblePlayerIds.includes(player.id)) this.elements.meetingControls.innerHTML = `<p class="role-rule">${player.name} cannot vote.</p>`; else { const buttons = living.map((target) => `<button class="button vote-button${existing === target.id ? " selected-vote" : ""}" data-vote="${target.id}" type="button">Eject ${target.name}</button>`).join(""); this.elements.meetingControls.innerHTML = `<p class="role-rule">Voting as <strong>${player.name}</strong>. Roles stay private.</p><div class="vote-buttons"><button class="button vote-button${existing === "skip" ? " selected-vote" : ""}" data-vote="skip" type="button">Skip vote</button>${buttons}</div><button class="button button-primary resolve-button" data-resolve-meeting type="button">Resolve votes</button>`; this.elements.meetingControls.querySelectorAll("[data-vote]").forEach((button) => button.addEventListener("click", () => this.handlers.onAction({ type: "vote", actorId: this.handlers.activePlayerId(), choice: button.dataset.vote }))); this.elements.meetingControls.querySelector("[data-resolve-meeting]").addEventListener("click", () => this.handlers.onAction({ type: "resolve-meeting", actorId: this.handlers.activePlayerId() })); } const tally = {}; Object.values(meeting.votes).forEach((choice) => { tally[choice] = (tally[choice] || 0) + 1; }); this.elements.meetingTally.innerHTML = Object.entries(tally).map(([choice, count]) => `<span class="vote-tally"><strong>${choice === "skip" ? "Skip" : model.state.players.find((candidate) => candidate.id === choice)?.name || "Unknown"}</strong><span>${count}</span></span>`).join("") || "No votes yet."; }
  renderHeader(model) { this.elements.roundStatus.textContent = model.state.winner ? `${model.state.winner[0].toUpperCase()}${model.state.winner.slice(1)} win` : "Round in progress"; this.elements.winnerBanner.textContent = model.state.winner ? `${model.state.winner} win this round!` : ""; }
  renderLegend(model) { this.elements.roleLegend.innerHTML = model.rules.roles.map((role) => `<div class="legend-item"><span class="legend-name" style="--role-color:${role.color}">${role.label}</span><span class="legend-rule">${role.rule}</span></div>`).join(""); }
  setError(message) { this.elements.broadcastError.textContent = message; }
}

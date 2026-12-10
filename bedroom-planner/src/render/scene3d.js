/**
 * 3D VIEW — orbit, isometric and eye-level walkthrough.
 * Plan (X, Y, Z) → three (x = X, y = Z, z = Y). 1 unit = 1 inch.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { buildItemMesh, materials, box } from './models.js';
import { footprint, isWallMounted } from '../furniture.js';
import { widthClass } from '../clearance.js';

const CLS = { good: 0x2e9e5b, warn: 0xe0a019, bad: 0xd93a3a };

export class Scene3D {
  constructor(container, app) {
    this.container = container;
    this.app = app; // { store, getGeometry, getAnalysis, onSelect, onDragStart, onDragMove, onDragEnd }
    this.mode = 'orbit';
    this.wallMode = 'cutaway';
    this.itemMeshes = new Map();

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    container.appendChild(r.domElement);
    r.domElement.style.touchAction = 'none';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdfe6ec);

    // Cameras
    this.persp = new THREE.PerspectiveCamera(50, 1, 1, 5000);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
    this.walkCam = new THREE.PerspectiveCamera(70, 1, 1, 3000);
    this.camera = this.persp;

    this.orbit = new OrbitControls(this.persp, r.domElement);
    this.orbit.enableDamping = true;
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.target.set(66, 20, 132);
    this.persp.position.set(-120, 330, 420);

    this.isoControls = new OrbitControls(this.ortho, r.domElement);
    this.isoControls.enableRotate = false;
    this.isoControls.enableDamping = true;
    this.isoControls.screenSpacePanning = true;
    this.isoControls.enabled = false;

    this.lights();
    this.structure = new THREE.Group(); this.scene.add(this.structure);
    this.furniture = new THREE.Group(); this.scene.add(this.furniture);
    this.overlay = new THREE.Group(); this.scene.add(this.overlay);
    this.selBox = new THREE.Box3Helper(new THREE.Box3(), 0x2b7de9); this.selBox.visible = false; this.scene.add(this.selBox);

    this.raycaster = new THREE.Raycaster();
    this.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.walk = { x: 106, y: 250, yaw: Math.PI, pitch: -0.05, keys: new Set(), move: [0, 0] };
    this.bindEvents();

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.clock = new THREE.Clock();
    const loop = () => { requestAnimationFrame(loop); this.tick(); };
    loop();
  }

  lights() {
    this.hemi = new THREE.HemisphereLight(0xfffaf0, 0xb8a990, 1.4);
    this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff3df, 1.6);
    sun.position.set(30, 320, -160);
    sun.target.position.set(66, 0, 120);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -180, right: 180, top: 220, bottom: -220, near: 10, far: 900 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.5;
    this.scene.add(sun, sun.target);
    this.fill = new THREE.DirectionalLight(0xe8f0ff, 0.35);
    this.fill.position.set(300, 200, 400);
    this.scene.add(this.fill);
  }

  /* ------------------------------------------------------------ */
  /* Structure                                                     */
  /* ------------------------------------------------------------ */
  buildStructure(g) {
    const M = materials();
    this.structure.clear();
    this.wallGroups = [];
    const H = g.settings.ceilingHeight, t = g.settings.wallThickness, F = g.rooms.footprint;

    // Floor (tiled) — one plane per room so the tiles stop at the walls
    const tileTex = M.tile(g.settings.floorTile);
    const floorRects = [g.rooms.bedroom, g.rooms.entry, g.netBathroom, ...g.openingRects];
    for (const r of floorRects) {
      const w = r.x1 - r.x0, l = r.y1 - r.y0;
      const tex = tileTex.clone(); tex.needsUpdate = true;
      tex.repeat.set(w / g.settings.floorTile, l / g.settings.floorTile);
      tex.offset.set(r.x0 / g.settings.floorTile, r.y0 / g.settings.floorTile);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.02 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set((r.x0 + r.x1) / 2, 0, (r.y0 + r.y1) / 2);
      m.receiveShadow = true;
      this.structure.add(m);
    }
    // ground outside
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ color: 0xc9cdc4, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(66, -0.5, 132); ground.receiveShadow = true;
    this.structure.add(ground);

    // Walls
    const normals = { top: [0, -1], left: [-1, 0], right: [1, 0], bottom: [0, 1], bathBedroom: [0, 1], bathEntry: [-1, 0] };
    for (const w of g.walls) {
      const grp = new THREE.Group();
      grp.userData = { wall: w.id, normal: normals[w.id], center: [(w.rect.x0 + w.rect.x1) / 2, (w.rect.y0 + w.rect.y1) / 2], exterior: w.exterior };
      const cuts = [...w.openings].sort((a, b) => a.from - b.from);
      const seg = (a, b, z0, z1) => {
        if (b - a < 0.01 || z1 - z0 < 0.01) return;
        const r = w.axis === 'x' ? { x0: a, x1: b, y0: w.rect.y0, y1: w.rect.y1 } : { x0: w.rect.x0, x1: w.rect.x1, y0: a, y1: b };
        const m = box(r.x1 - r.x0, z1 - z0, r.y1 - r.y0, M.wall, (r.x0 + r.x1) / 2, (z0 + z1) / 2, (r.y0 + r.y1) / 2);
        m.castShadow = false;
        grp.add(m);
      };
      let cur = w.from;
      for (const o of cuts) {
        seg(cur, o.from, 0, H);
        seg(o.from, o.to, 0, o.z0);       // below window
        seg(o.from, o.to, o.z1, H);       // header above opening
        cur = o.to;
      }
      seg(cur, w.to, 0, H);
      // baseboard on the bedroom-facing side of perimeter walls
      this.structure.add(grp);
      this.wallGroups.push(grp);
    }

    this.buildWindow(g);
    this.buildDoors(g);

    // Ceiling + fans + lights
    this.ceiling = new THREE.Group();
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(F.x1 - F.x0 + 2 * t, F.y1 - F.y0 + 2 * t), M.ceiling);
    ceil.rotation.x = Math.PI / 2; ceil.position.set((F.x0 + F.x1) / 2, H, (F.y0 + F.y1) / 2);
    this.ceiling.add(ceil);
    this.structure.add(this.ceiling);

    this.fans = new THREE.Group();
    this.fanBlades = [];
    for (const f of g.settings.ceilingFans) {
      const fan = new THREE.Group();
      fan.position.set(f.x, H, f.y);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 8, 8), M.metal); rod.position.y = -4; fan.add(rod);
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(5, 4.5, 4, 20), M.metal); motor.position.y = -10; fan.add(motor);
      const blades = new THREE.Group(); blades.position.y = -10.5;
      for (let i = 0; i < 5; i++) {
        const piv = new THREE.Group(); piv.rotation.y = (i / 5) * Math.PI * 2;
        const bl = box(f.diameter / 2 - 5, 0.4, 5, M.fan, (f.diameter / 2 - 5) / 2 + 5, 0, 0);
        bl.castShadow = false; piv.add(bl); blades.add(piv);
      }
      fan.add(blades); this.fanBlades.push(blades);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(4.5, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.lamp);
      bowl.position.y = -12; fan.add(bowl);
      const light = new THREE.PointLight(0xffe9c4, 900, 260, 1.6); light.position.y = -16; fan.add(light);
      this.fans.add(fan);
    }
    // flush ceiling lights in bathroom and entry
    for (const [x, y] of [[(g.netBathroom.x0 + g.netBathroom.x1) / 2, (g.netBathroom.y0 + g.netBathroom.y1) / 2], [106, 228]]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 2, 24), M.lamp);
      lamp.position.set(x, H - 1, y); this.fans.add(lamp);
    }
    this.structure.add(this.fans);
    this.buildBaseboards(g);
    this.applyWallMode();
  }

  /** White baseboards along room-facing wall faces (skipping door openings). */
  buildBaseboards(g) {
    const M = materials(), H = 4, T = 0.6, t = g.settings.wallThickness;
    const adj = g.openings.find((o) => o.id === 'adjoining'), bath = g.openings.find((o) => o.id === 'bath'), ext = g.openings.find((o) => o.id === 'exterior');
    const nb = g.netBathroom;
    // [wall group, axis, fixed coord, from, to, side(+1 = board on + side of line)]
    const runs = [
      ['left', 'y', 0, 0, 192, 1], ['top', 'x', 0, 0, 132, 1], ['right', 'y', 132, 0, adj.from, -1], ['right', 'y', 132, adj.to, 264, -1],
      ['bathBedroom', 'x', 192, 0, 80, -1], ['bathEntry', 'y', 80, 192 + t, bath.from, 1], ['bathEntry', 'y', 80, bath.to, 264, 1],
      ['bottom', 'x', 264, 80, ext.from, -1], ['bottom', 'x', 264, ext.to, 132, -1],
      // bathroom interior
      ['left', 'y', 0, nb.y0, nb.y1, 1], ['bathBedroom', 'x', nb.y0, nb.x0, nb.x1, 1], ['bathEntry', 'y', nb.x1, nb.y0, bath.from, -1],
      ['bathEntry', 'y', nb.x1, bath.to, nb.y1, -1], ['bottom', 'x', 264, nb.x0, nb.x1, -1],
    ];
    for (const [w, axis, pos, a, b, side] of runs) {
      if (b - a < 0.5) continue;
      const m = axis === 'x'
        ? box(b - a, H, T, M.trim, (a + b) / 2, H / 2, pos + side * T / 2)
        : box(T, H, b - a, M.trim, pos + side * T / 2, H / 2, (a + b) / 2);
      this.wallGroup(w).add(m);
    }
  }

  /**
   * Photo-quality still from the real model: daylight through the window,
   * soft shadows, environment reflections, ceiling + fan light on.
   * view: { pos:[x,y,z], target:[x,y,z], fov, interior } in three coords (y = height).
   */
  renderPhoto({ pos, target, fov = 60, width = 1920, height = 1080, interior = true } = {}) {
    const r = this.renderer, sc = this.scene;
    if (!this.envMap) {
      const pm = new THREE.PMREMGenerator(r);
      this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
    }
    const cam = new THREE.PerspectiveCamera(fov, width / height, 1, 4000);
    if (pos) { cam.position.set(...pos); cam.lookAt(new THREE.Vector3(...target)); }
    else { cam.position.copy(this.camera.position); cam.quaternion.copy(this.camera.quaternion); if (this.camera.isPerspectiveCamera) cam.fov = this.camera.fov; cam.updateProjectionMatrix(); }

    // --- save
    const saved = {
      bg: sc.background, env: sc.environment, envI: sc.environmentIntensity, exp: r.toneMappingExposure,
      size: r.getSize(new THREE.Vector2()), pr: r.getPixelRatio(), overlay: this.overlay.visible, sel: this.selBox.visible,
      ceil: this.ceiling.visible, fans: this.fans.visible,
      walls: this.wallGroups.map((w) => [w.visible, w.scale.y]),
      hemi: this.hemi.intensity, sun: [this.sun.intensity, this.sun.position.clone(), this.sun.target.position.clone(), this.sun.shadow.radius],
      fill: this.fill.intensity, mapSize: this.sun.shadow.mapSize.x,
    };
    const casters = [];
    this.structure.traverse((o) => { if (o.isMesh && !o.castShadow && o.material !== materials().glass) { casters.push(o); o.castShadow = true; } });

    // --- photo setup
    sc.background = new THREE.Color(0xcfe2f1);
    sc.environment = this.envMap; sc.environmentIntensity = 0.32;
    r.toneMappingExposure = 1.0;
    this.overlay.visible = false; this.selBox.visible = false;
    this.ceiling.visible = interior; this.fans.visible = interior;
    for (const w of this.wallGroups) { w.scale.y = 1; w.visible = interior ? true : w.visible; }
    if (!interior && this.wallMode === 'cutaway') this.updateCutaway();
    this.hemi.intensity = interior ? 0.55 : 0.9;
    this.sun.intensity = 4.2;
    this.sun.position.set(20, 230, -260); this.sun.target.position.set(70, 0, 70);
    this.sun.shadow.radius = 4;
    if (this.sun.shadow.mapSize.x !== 4096) { this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.fill.intensity = interior ? 0.0 : 0.3;
    const lamps = []; this.fans.traverse((o) => { if (o.isPointLight) { lamps.push([o, o.intensity, o.castShadow]); o.intensity = 1600; o.castShadow = true; o.shadow.mapSize.set(1024, 1024); o.shadow.bias = -0.002; } });

    // reflections of the actual room for mirrors and the TV screen
    const cubeRT = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
    const cubeCam = new THREE.CubeCamera(1, 1000, cubeRT);
    cubeCam.position.set(66, 52, 105);
    const M = materials();
    const reflective = [M.mirror, M.screen];
    const savedMat = reflective.map((m) => [m.envMap, m.color.getHex(), m.roughness, m.envMapIntensity]);
    this.selBox.visible = false;
    cubeCam.update(r, sc);
    M.mirror.envMap = cubeRT.texture; M.mirror.color.setHex(0xffffff); M.mirror.roughness = 0.02; M.mirror.envMapIntensity = 1.0;
    M.screen.envMap = cubeRT.texture; M.screen.envMapIntensity = 0.35;

    r.setPixelRatio(1); r.setSize(width, height, false);
    r.render(sc, cam);
    reflective.forEach((m, i) => { [m.envMap, , m.roughness, m.envMapIntensity] = savedMat[i]; m.color.setHex(savedMat[i][1]); m.needsUpdate = true; });
    cubeRT.dispose();
    const url = r.domElement.toDataURL('image/png');

    // --- restore
    for (const o of casters) o.castShadow = false;
    for (const [l, i, cs] of lamps) { l.intensity = i; l.castShadow = cs; }
    sc.background = saved.bg; sc.environment = saved.env; sc.environmentIntensity = saved.envI; r.toneMappingExposure = saved.exp;
    this.overlay.visible = saved.overlay; this.selBox.visible = saved.sel; this.ceiling.visible = saved.ceil; this.fans.visible = saved.fans;
    this.wallGroups.forEach((w, i) => { w.visible = saved.walls[i][0]; w.scale.y = saved.walls[i][1]; });
    this.hemi.intensity = saved.hemi; this.fill.intensity = saved.fill;
    this.sun.intensity = saved.sun[0]; this.sun.position.copy(saved.sun[1]); this.sun.target.position.copy(saved.sun[2]); this.sun.shadow.radius = saved.sun[3];
    r.setPixelRatio(saved.pr); r.setSize(saved.size.x, saved.size.y, false);
    this.resize();
    return url;
  }

  wallGroup(id) { return this.wallGroups.find((w) => w.userData.wall === id); }

  buildWindow(g) {
    const M = materials();
    const w = g.window, t = g.settings.wallThickness, H = g.settings.ceilingHeight;
    const W = w.x1 - w.x0, h = w.top - w.sill, cx = (w.x0 + w.x1) / 2;
    const grp = new THREE.Group();
    // frame + sash
    const fr = 2;
    grp.add(box(W, fr, t + 1, M.trim, cx, w.sill + fr / 2, -t / 2));
    grp.add(box(W, fr, t + 1, M.trim, cx, w.top - fr / 2, -t / 2));
    grp.add(box(fr, h, t + 1, M.trim, w.x0 + fr / 2, (w.sill + w.top) / 2, -t / 2));
    grp.add(box(fr, h, t + 1, M.trim, w.x1 - fr / 2, (w.sill + w.top) / 2, -t / 2));
    grp.add(box(W - 2 * fr, 1.5, 1.5, M.trim, cx, (w.sill + w.top) / 2, -t / 2));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * fr, h - 2 * fr), M.glass);
    glass.position.set(cx, (w.sill + w.top) / 2, -t / 2);
    grp.add(glass);
    // sill + casing on room side
    grp.add(box(W + 6, 1, 3, M.trim, cx, w.sill - 0.5, 1));
    // blinds — lowered to 60% of the window
    const slats = Math.floor((h * 0.6) / 1.6);
    for (let i = 0; i < slats; i++) {
      const s = box(W - 3, 0.12, 1.8, M.blinds, cx, w.top - 2 - i * 1.6, 1.2, false);
      s.rotation.x = -0.35; grp.add(s);
    }
    grp.add(box(W - 2, 2, 2.5, M.blinds, cx, w.top - 1, 1.2));
    // curtain rod + two panels with folds
    const rodY = Math.min(H - 3, w.top + 6);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, W + 30, 10), M.metal);
    rod.rotation.z = Math.PI / 2; rod.position.set(cx, rodY, 4); grp.add(rod);
    const panelH = rodY - 1;
    for (const side of [-1, 1]) {
      const px = side < 0 ? w.x0 - 6 : w.x1 + 6;
      const panelW = 20;
      const geo = new THREE.PlaneGeometry(panelW, panelH, 24, 1);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 1.1) * 1.4);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, M.curtain);
      m.position.set(px, panelH / 2 + 1, 5);
      m.castShadow = true;
      grp.add(m);
    }
    this.wallGroup('top').add(grp);
  }

  buildDoors(g) {
    const M = materials();
    const t = g.settings.wallThickness, F = g.rooms.footprint;
    // Adjoining doorway: trimmed opening, no door on the bedroom side
    const adj = g.openings.find((o) => o.id === 'adjoining');
    const tw = g.settings.adjoiningDoor.trimWidth, dh = adj.z1;
    const grp = new THREE.Group();
    for (const y of [adj.from - tw / 2, adj.to + tw / 2]) grp.add(box(0.75, dh + tw, tw, M.trim, F.x1 - 0.375, (dh + tw) / 2, y));
    grp.add(box(0.75, tw, adj.to - adj.from + 2 * tw, M.trim, F.x1 - 0.375, dh + tw / 2, (adj.from + adj.to) / 2));
    // jambs
    for (const y of [adj.from + 0.375, adj.to - 0.375]) grp.add(box(t, dh, 0.75, M.trim, F.x1 + t / 2, dh / 2, y));
    grp.add(box(t, 0.75, adj.to - adj.from, M.trim, F.x1 + t / 2, dh - 0.375, (adj.from + adj.to) / 2));
    // barn door inside the adjoining room, slid mostly open
    const slabW = adj.to - adj.from + 4;
    const slab = barnDoor(slabW, dh + 2, M);
    slab.position.set(F.x1 + t + 1.5, 0, adj.to + slabW / 2 - 8);
    grp.add(slab);
    grp.add(box(1, 1.5, slabW * 2 + 6, M.metal, F.x1 + t + 0.7, dh + 4, adj.from + slabW - 2));
    // a stub of the adjoining room so the doorway doesn't open onto nothing
    const ax0 = F.x1 + t, ax1 = ax0 + 72, ay0 = 0, ay1 = 120;
    const afl = new THREE.Mesh(new THREE.PlaneGeometry(ax1 - ax0, ay1 - ay0), new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.6 }));
    afl.rotation.x = -Math.PI / 2; afl.position.set((ax0 + ax1) / 2, 0.05, (ay0 + ay1) / 2); afl.receiveShadow = true; grp.add(afl);
    const aw = M.wall.clone(); aw.color = new THREE.Color(0xcdbd9f);
    grp.add(box(4, g.settings.ceilingHeight, ay1 - ay0, aw, ax1 + 2, g.settings.ceilingHeight / 2, (ay0 + ay1) / 2, false));
    grp.add(box(ax1 - ax0 + 4, g.settings.ceilingHeight, 4, aw, (ax0 + ax1) / 2, g.settings.ceilingHeight / 2, ay0 - 2, false));
    grp.add(box(ax1 - ax0 + 4, g.settings.ceilingHeight, 4, aw, (ax0 + ax1) / 2, g.settings.ceilingHeight / 2, ay1 + 2, false));
    this.wallGroup('right').add(grp);

    // Bathroom barn door — on the ENTRY side of the X=80 wall
    const b = g.openings.find((o) => o.id === 'bath');
    const bw = b.to - b.from + 4;
    const bd = barnDoor(bw, b.z1 + 2, M);
    const parkY = Math.min(b.to + bw / 2 - 2, F.y1 - bw / 2 - 1);
    bd.position.set(80 + 1.5, 0, parkY);
    this.wallGroup('bathEntry').add(bd);
    this.wallGroup('bathEntry').add(box(1, 1.5, Math.min(bw * 2, F.y1 - b.from + 2), M.metal, 80 + 0.7, b.z1 + 4, (b.from - 2 + F.y1) / 2));
    for (const y of [b.from + 0.375, b.to - 0.375]) this.wallGroup('bathEntry').add(box(t, b.z1, 0.75, M.trim, 80 - t / 2, b.z1 / 2, y));

    // Exterior door — closed slab in the bottom wall
    const e = g.openings.find((o) => o.id === 'exterior');
    const ew = e.to - e.from;
    const door = new THREE.Group();
    door.add(box(ew - 0.5, e.z1 - 0.5, 1.75, M.door, (e.from + e.to) / 2, e.z1 / 2, F.y1 + 1));
    for (const [yy, hh] of [[e.z1 * 0.72, e.z1 * 0.32], [e.z1 * 0.3, e.z1 * 0.4]])
      door.add(box(ew - 10, hh, 0.4, M.trim, (e.from + e.to) / 2, yy, F.y1 - 0.1));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8), M.knob);
    const hingeRight = g.settings.exteriorDoor.hinge !== 'left';
    knob.position.set(hingeRight ? e.from + 3 : e.to - 3, 36, F.y1 - 1); door.add(knob);
    this.wallGroup('bottom').add(door);
  }

  /* ------------------------------------------------------------ */
  /* Furniture                                                     */
  /* ------------------------------------------------------------ */
  syncFurniture(items, selected) {
    const keep = new Set();
    for (const it of items) {
      keep.add(it.id);
      const key = JSON.stringify([it.dims, it.options]);
      let entry = this.itemMeshes.get(it.id);
      if (!entry || entry.key !== key) {
        if (entry) this.furniture.remove(entry.mesh);
        entry = { key, mesh: buildItemMesh(it) };
        this.itemMeshes.set(it.id, entry);
        this.furniture.add(entry.mesh);
      }
      entry.mesh.position.set(it.cx, 0, it.cy);
      entry.mesh.rotation.y = -THREE.MathUtils.degToRad(it.rot);
    }
    for (const [id, e] of this.itemMeshes) if (!keep.has(id)) { this.furniture.remove(e.mesh); this.itemMeshes.delete(id); }
    const sel = this.itemMeshes.get(selected);
    if (sel) { this.selBox.box.setFromObject(sel.mesh); this.selBox.visible = true; } else this.selBox.visible = false;
  }

  syncOverlay(g, analysis, show) {
    this.overlay.clear();
    if (!show || !analysis) return;
    const flat = (r, color, opacity, y = 0.15) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set((r.x0 + r.x1) / 2, y, (r.y0 + r.y1) / 2);
      m.renderOrder = 2; this.overlay.add(m);
    };
    const blocked = new Set((analysis.validation?.blocked || []).map((b) => b.zone));
    for (const z of g.keepClear) {
      if (z.id === 'entry') continue;
      flat(z, blocked.has(z.id) ? CLS.bad : CLS.good, blocked.has(z.id) ? 0.45 : 0.12, 0.2);
      if (blocked.has(z.id) && z.id === 'adjoining') {
        const o = g.openings.find((x) => x.id === 'adjoining');
        const warn = box(1, o.z1, o.to - o.from, new THREE.MeshBasicMaterial({ color: CLS.bad, transparent: true, opacity: 0.35 }), 132 + 0.5, o.z1 / 2, (o.from + o.to) / 2, false);
        this.overlay.add(warn);
      }
    }
    for (const f of analysis.metrics.fronts) flat(f.zone, f.ok ? CLS.good : CLS.bad, f.ok ? 0.1 : 0.35, 0.25);
    for (const w of analysis.metrics.walkways) {
      if (!w.path?.length) continue;
      const pts = w.path.map(([x, y]) => new THREE.Vector3(x, 0.6, y));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: CLS[widthClass(w.width)], transparent: true, opacity: 0.85 }));
      this.overlay.add(line);
    }
  }

  /* ------------------------------------------------------------ */
  /* View modes                                                    */
  /* ------------------------------------------------------------ */
  setMode(mode) {
    this.mode = mode;
    this.orbit.enabled = mode === 'orbit';
    this.isoControls.enabled = mode === 'iso';
    if (mode === 'orbit') this.camera = this.persp;
    if (mode === 'iso') { this.camera = this.ortho; this.setupIso(); }
    if (mode === 'walk') { this.camera = this.walkCam; }
    this.applyWallMode();
    this.resize();
  }
  setupIso() {
    const c = new THREE.Vector3(66, 30, 132);
    const dir = new THREE.Vector3(-1, 1.1, 1).normalize();
    this.ortho.position.copy(c).addScaledVector(dir, 800);
    this.ortho.up.set(0, 1, 0);
    this.isoControls.target.copy(c);
    this.ortho.lookAt(c);
    this.ortho.zoom = 1;
    this.isoControls.update();
  }
  setWallMode(m) { this.wallMode = m; this.applyWallMode(); }
  applyWallMode() {
    if (!this.wallGroups) return;
    const walk = this.mode === 'walk';
    this.ceiling.visible = walk;
    this.fans.visible = walk || this.wallMode === 'full' || this.wallMode === 'cutaway';
    for (const g of this.wallGroups) {
      g.visible = walk || this.wallMode !== 'hidden';
      g.scale.y = !walk && this.wallMode === 'low' ? 0.25 : 1;
    }
    this.updateCutaway();
  }
  updateCutaway() {
    if (!this.wallGroups || this.mode === 'walk' || this.wallMode !== 'cutaway') return;
    const cam = this.camera.position;
    const dirMode = this.mode === 'iso';
    const camDir = new THREE.Vector3(); this.camera.getWorldDirection(camDir);
    for (const g of this.wallGroups) {
      const [nx, ny] = g.userData.normal, [cx, cy] = g.userData.center;
      // hide walls whose outside faces the camera
      const facingCam = dirMode ? (-camDir.x * nx + -camDir.z * ny) > 0.05 : ((cam.x - cx) * nx + (cam.z - cy) * ny) > 0;
      // exterior walls facing the camera disappear; bathroom partitions drop to knee height
      if (g.userData.exterior) { g.visible = !facingCam; g.scale.y = 1; }
      else { g.visible = true; g.scale.y = facingCam ? 0.25 : 1; }
    }
  }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.persp.aspect = this.walkCam.aspect = w / h;
    this.persp.updateProjectionMatrix(); this.walkCam.updateProjectionMatrix();
    const span = 340, a = w / h;
    Object.assign(this.ortho, a > 1 ? { left: -span * a / 2, right: span * a / 2, top: span / 2, bottom: -span / 2 } : { left: -span / 2, right: span / 2, top: span / a / 2, bottom: -span / a / 2 });
    this.ortho.updateProjectionMatrix();
  }

  resetView() {
    if (this.mode === 'orbit') { this.orbit.target.set(66, 20, 132); this.persp.position.set(-120, 330, 420); this.orbit.update(); }
    if (this.mode === 'iso') this.setupIso();
    if (this.mode === 'walk') Object.assign(this.walk, { x: 106, y: 250, yaw: Math.PI, pitch: -0.05 });
  }

  /** Preset orbit camera angles for inspection/screenshots. */
  setOrbitView(name) {
    const views = {
      southwest: [[-120, 330, 420], [66, 20, 132]],
      northeast: [[300, 300, -150], [66, 20, 120]],
      overhead: [[66, 520, 140], [66, 0, 132]],
      fromEntry: [[106, 150, 360], [66, 30, 80]],
      fromWindow: [[66, 170, -140], [66, 20, 120]],
    };
    const v = views[name]; if (!v) return;
    this.persp.position.set(...v[0]); this.orbit.target.set(...v[1]); this.orbit.update();
  }

  /* ------------------------------------------------------------ */
  /* Interaction                                                   */
  /* ------------------------------------------------------------ */
  pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster;
  }
  floorPoint(e) {
    const p = new THREE.Vector3();
    return this.pick(e).ray.intersectPlane(this.floorPlane, p) ? p : null;
  }

  bindEvents() {
    const el = this.renderer.domElement;
    let drag = null, walkDrag = null;
    el.addEventListener('pointerdown', (e) => {
      if (this.mode === 'walk') { walkDrag = { x: e.clientX, y: e.clientY, yaw: this.walk.yaw, pitch: this.walk.pitch }; el.setPointerCapture(e.pointerId); return; }
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const hits = this.pick(e).intersectObjects(this.furniture.children, true);
      const hit = hits.find((h) => h.object.userData.itemId);
      if (!hit) { this.downEmpty = { x: e.clientX, y: e.clientY }; return; }
      const id = hit.object.userData.itemId;
      const item = this.app.store.item(id);
      const p = this.floorPoint(e);
      this.app.onSelect(id);
      if (!p) return;
      drag = { id, dx: p.x - item.cx, dy: p.z - item.cy, moved: false, pid: e.pointerId };
      this.orbit.enabled = this.isoControls.enabled = false;
      el.setPointerCapture(e.pointerId);
      this.app.onDragStart?.(id);
    });
    el.addEventListener('pointermove', (e) => {
      if (walkDrag) {
        this.walk.yaw = walkDrag.yaw - (e.clientX - walkDrag.x) * 0.005;
        this.walk.pitch = Math.max(-1.2, Math.min(1.2, walkDrag.pitch - (e.clientY - walkDrag.y) * 0.005));
        return;
      }
      if (!drag || e.pointerId !== drag.pid) return;
      const p = this.floorPoint(e); if (!p) return;
      drag.moved = true;
      this.app.onDragMove(drag.id, p.x - drag.dx, p.z - drag.dy);
    });
    const up = (e) => {
      walkDrag = null;
      if (drag) {
        this.app.onDragEnd(drag.id, drag.moved);
        drag = null;
        this.orbit.enabled = this.mode === 'orbit';
        this.isoControls.enabled = this.mode === 'iso';
      } else if (this.downEmpty && Math.hypot(e.clientX - this.downEmpty.x, e.clientY - this.downEmpty.y) < 4) {
        this.app.onSelect(null);
      }
      this.downEmpty = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => { if (this.mode === 'walk' && !isTyping(e)) this.walk.keys.add(e.key.toLowerCase()); });
    window.addEventListener('keyup', (e) => this.walk.keys.delete(e.key.toLowerCase()));
  }

  /** On-screen joystick input for touch walkthrough: fwd/right in [-1, 1]. */
  setWalkInput(fwd, right) { this.walk.move = [fwd, right]; }

  stepWalk(dt) {
    const w = this.walk, k = w.keys;
    let f = w.move[0], s = w.move[1];
    if (k.has('w') || k.has('arrowup')) f += 1;
    if (k.has('s') || k.has('arrowdown')) f -= 1;
    if (k.has('a')) s -= 1;
    if (k.has('d')) s += 1;
    if (k.has('arrowleft') || k.has('q')) w.yaw += dt * 1.6;
    if (k.has('arrowright') || k.has('e')) w.yaw -= dt * 1.6;
    if (f || s) {
      const speed = 48 * dt; // 4 ft/s
      const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw);
      const rx = Math.cos(w.yaw), rz = -Math.sin(w.yaw);
      const nx = w.x + (fx * f + rx * s) * speed, ny = w.y + (fz * f + rz * s) * speed;
      if (this.canStand(nx, ny)) { w.x = nx; w.y = ny; }
      else if (this.canStand(nx, w.y)) w.x = nx;
      else if (this.canStand(w.x, ny)) w.y = ny;
    }
    const eye = 64;
    this.walkCam.position.set(w.x, eye, w.y);
    this.walkCam.rotation.order = 'YXZ';
    this.walkCam.rotation.set(w.pitch, w.yaw, 0);
  }
  canStand(x, y) {
    const grid = this.app.getAnalysis()?.walk?.grid;
    if (!grid) return true;
    const [i, j] = grid.toCell(x, y);
    if (i < 0 || j < 0 || i >= grid.W || j >= grid.H) return false;
    return grid.width[j * grid.W + i] >= 10; // keep ~5" from walls/furniture
  }

  tick() {
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.mode === 'orbit') this.orbit.update();
    if (this.mode === 'iso') this.isoControls.update();
    if (this.mode === 'walk') this.stepWalk(dt);
    for (const b of this.fanBlades || []) b.rotation.y += dt * (this.spinFans ? 4 : 0);
    this.updateCutaway();
    if (this.container.offsetParent !== null) this.renderer.render(this.scene, this.camera);
  }

  toPNG() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }
}

function barnDoor(w, h, M) {
  const g = new THREE.Group();
  g.add(box(1.5, h, w, M.barn, 0, h / 2, 0));
  for (const z of [-w / 3, 0, w / 3]) g.add(box(1.7, h - 2, 0.3, M.woodDark, 0, h / 2, z + w / 6));
  for (const y of [8, h / 2, h - 8]) g.add(box(1.8, 3, w - 2, M.woodDark, 0, y, 0));
  g.add(box(1.8, 3, Math.hypot(w - 4, h / 2 - 12), M.woodDark, 0, h / 2 + (h / 2 - 8) / 2 - 2, 0).rotateX(Math.atan2(h / 2 - 16, w - 4)));
  return g;
}

const isTyping = (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName);
export { footprint, isWallMounted };

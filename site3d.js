/* "Watch it go up": a detailed commercial building that builds itself in the 7 WGC steps.
 * Two-story steel-frame office/retail building, 84' x 54', with its site: utilities, foundations,
 * steel, roof, envelope and MEP, storefront, and the finished lot. Units are feet; x = width,
 * z = depth (front faces +z, toward the parking lot), y = up.
 * Listens for "wgc:stage" (detail 0…6) from app.js. Drag to turn. Repeating pieces (bolts, joists,
 * rebar, mullions) are instanced so the scene stays fast on phones. */
import * as THREE from "./vendor/three.module.js";

const host = document.getElementById("site3d");
if (host) start(host);

function start(host) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch {
    host.classList.add("no-webgl");
    return;
  }
  const small = Math.min(innerWidth, innerHeight) < 700;
  renderer.setPixelRatio(Math.min(small ? 1.75 : 2, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x141618, 330, 640);
  const camera = new THREE.PerspectiveCamera(30, 1, 2, 1600);

  /* ---------- light ---------- */
  scene.add(new THREE.HemisphereLight(0xeef2f6, 0x1d2024, 1.35));
  const sun = new THREE.DirectionalLight(0xfff0da, 2.9);
  sun.position.set(130, 190, 110);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1536 : 2048, small ? 1536 : 2048);
  Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 10, far: 520 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xdfe6ee, 0.6);
  rim.position.set(-160, 90, -140);
  scene.add(rim);

  /* ---------- textures (drawn, no image files) ---------- */
  const tex = (w, h, draw, rx = 1, ry = 1) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const deckTex = (rx, ry) => tex(32, 32, (g) => {
    g.fillStyle = "#9aa1a9"; g.fillRect(0, 0, 32, 32);
    g.fillStyle = "#6e757d"; g.fillRect(0, 0, 32, 10);
    g.fillStyle = "#b5bbc2"; g.fillRect(0, 10, 32, 3);
  }, rx, ry);
  const panelTex = tex(96, 8, (g) => {
    const gr = g.createLinearGradient(0, 0, 96, 0);
    gr.addColorStop(0, "#c3c8cd"); gr.addColorStop(0.5, "#d3d7db"); gr.addColorStop(1, "#c6cbd0");
    g.fillStyle = gr; g.fillRect(0, 0, 96, 8);
    g.fillStyle = "#8f969d"; g.fillRect(0, 0, 3, 8);
  }, 1 / 3, 1);
  const blockTex = tex(128, 64, (g) => {
    g.fillStyle = "#a9a49b"; g.fillRect(0, 0, 128, 64);
    g.fillStyle = "#8a857c";
    for (let y = 0; y < 64; y += 32) { g.fillRect(0, y, 128, 2); const o = (y / 32) % 2 ? 32 : 0; for (let x = o; x < 128 + 64; x += 64) g.fillRect(x, y, 2, 32); }
  }, 6, 30);
  const stoneTex = tex(128, 128, (g) => {
    g.fillStyle = "#b9ab95"; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) { const v = 150 + Math.random() * 60; g.fillStyle = `rgba(${v},${v - 12},${v - 30},.35)`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
    g.fillStyle = "rgba(90,80,65,.5)";
    for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 2);
    for (let y = 0; y < 128; y += 32) for (let x = (y / 32) % 2 ? 0 : 32; x < 128; x += 64) g.fillRect(x, y, 2, 32);
  }, 1, 6);
  const rollTex = tex(8, 64, (g) => {
    g.fillStyle = "#aab1b8"; g.fillRect(0, 0, 8, 64);
    for (let y = 0; y < 64; y += 8) { g.fillStyle = "#7f868d"; g.fillRect(0, y, 8, 2); }
  }, 1, 1);
  const fenceTex = tex(32, 32, (g) => {
    g.clearRect(0, 0, 32, 32);
    g.strokeStyle = "rgba(200,205,210,.9)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 16); g.lineTo(16, 0); g.lineTo(32, 16); g.lineTo(16, 32); g.closePath(); g.stroke();
  }, 1, 1);
  const drawSign = (g) => {
    g.fillStyle = "#1b1d20"; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = "#f47b20"; g.fillRect(0, 0, 1024, 26); g.fillRect(0, 486, 1024, 26);
    g.fillStyle = "#ffffff"; g.font = "800 120px 'Barlow Condensed', Arial Narrow, sans-serif"; g.textAlign = "center";
    g.fillText("WESTERN", 512, 210);
    g.fillStyle = "#f47b20"; g.font = "700 64px 'Barlow Condensed', Arial Narrow, sans-serif";
    g.fillText("GENERAL CONTRACTING", 512, 300);
    g.fillStyle = "#b4bec8"; g.font = "600 40px Inter, Arial, sans-serif";
    g.fillText("Commercial project in progress", 512, 400);
  };
  const signTex = tex(1024, 512, drawSign);
  document.fonts?.ready.then(() => { drawSign(signTex.image.getContext("2d")); signTex.needsUpdate = true; });
  signTex.wrapS = signTex.wrapT = THREE.ClampToEdgeWrapping;

  /* ---------- materials ---------- */
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });
  const mat = {
    ground: M(0x1c1f23, { roughness: 1 }),
    soil: M(0x4a4038, { roughness: 1 }),
    soilDark: M(0x2e2823, { roughness: 1 }),
    concrete: M(0xb9bcc0, { roughness: 0.9 }),
    concreteLight: M(0xcfd1d3, { roughness: 0.9 }),
    lumber: M(0xd9a066, { roughness: 0.7 }),
    rebar: M(0x5a4a3e, { metalness: 0.5, roughness: 0.5 }),
    steel: M(0x6d7680, { metalness: 0.55, roughness: 0.45 }),
    steelDark: M(0x3e444b, { metalness: 0.5, roughness: 0.5 }),
    joist: M(0x8a939c, { metalness: 0.5, roughness: 0.5 }),
    deck: M(0xffffff, { map: deckTex(1, 54), metalness: 0.35, roughness: 0.55 }),
    roofDeck: M(0xffffff, { map: deckTex(1, 54), metalness: 0.35, roughness: 0.55 }),
    membrane: M(0xd7dade, { roughness: 0.75 }),
    block: M(0xffffff, { map: blockTex, roughness: 0.95 }),
    panel: M(0xffffff, { map: panelTex, metalness: 0.25, roughness: 0.5, side: THREE.DoubleSide }),
    stone: M(0xffffff, { map: stoneTex, roughness: 0.95 }),
    band: M(0x2b2f34, { metalness: 0.4, roughness: 0.4 }),
    mullion: M(0x2f3439, { metalness: 0.6, roughness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x6f8ea3, metalness: 0.6, roughness: 0.08, transparent: true, opacity: 0.62, emissive: 0xffd6a0, emissiveIntensity: 0 }),
    rtu: M(0xc9cdd1, { metalness: 0.4, roughness: 0.5 }),
    fan: M(0x2a2e33, { metalness: 0.4, roughness: 0.5 }),
    duct: M(0xb7c0c9, { metalness: 0.75, roughness: 0.3 }),
    pipe: M(0x8d969f, { metalness: 0.6, roughness: 0.4 }),
    water: M(0x2f6bff, { roughness: 0.4 }),
    sewer: M(0x3f8f5e, { roughness: 0.5 }),
    conduit: M(0xd9b44a, { metalness: 0.4, roughness: 0.4 }),
    gear: M(0x9aa2aa, { metalness: 0.4, roughness: 0.5 }),
    orange: M(0xf47b20, { metalness: 0.25, roughness: 0.5 }),
    yellow: M(0xe9b53a, { metalness: 0.2, roughness: 0.55 }),
    rubber: M(0x1d1f22, { roughness: 0.9 }),
    cabGlass: M(0x26323c, { metalness: 0.5, roughness: 0.15 }),
    white: M(0xeceef0, { roughness: 0.6 }),
    roll: M(0xffffff, { map: rollTex, metalness: 0.4, roughness: 0.45 }),
    asphalt: M(0x2a2d31, { roughness: 0.95 }),
    stripe: M(0xf2f2ee, { roughness: 0.7 }),
    plant: M(0x3f7f55, { roughness: 0.9 }),
    plant2: M(0x2f6a47, { roughness: 0.9 }),
    trunk: M(0x5f4330),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff3dd, emissive: 0xffe2b0, emissiveIntensity: 0 }),
    sign: new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 }),
    fence: new THREE.MeshStandardMaterial({ map: fenceTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5 }),
  };
  const CAR = [0x9aa1a9, 0x23272c, 0xe6e8ea, 0x3d4b5c, 0x7a6a52, 0x5b6168, 0xd9dcdf].map((c) => M(c, { metalness: 0.6, roughness: 0.3 }));

  /* ---------- building blocks ---------- */
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const UNIT = new THREE.BoxGeometry(1, 1, 1);
  const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  const dummy = new THREE.Object3D();
  class Batch {
    constructor(m, geo = UNIT) { this.m = m; this.geo = geo; this.list = []; }
    box(w, h, d, x, y, z, ry = 0) {
      dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(w, h, d);
      dummy.updateMatrix(); this.list.push(dummy.matrix.clone()); return this;
    }
    beam(p, q, t, t2 = t) {
      const a = V(p), b = V(q);
      dummy.position.copy(a).add(b).multiplyScalar(0.5); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.lookAt(b); dummy.scale.set(t, t2, a.distanceTo(b));
      dummy.updateMatrix(); this.list.push(dummy.matrix.clone()); return this;
    }
    rod(p, q, r) { // cylinder from p to q
      const a = V(p), b = V(q);
      dummy.position.copy(a).add(b).multiplyScalar(0.5); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.lookAt(b); dummy.rotateX(Math.PI / 2); dummy.scale.set(r * 2, a.distanceTo(b), r * 2);
      dummy.updateMatrix(); this.list.push(dummy.matrix.clone()); return this;
    }
    build() {
      const im = new THREE.InstancedMesh(this.geo, this.m, this.list.length);
      this.list.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      return im;
    }
  }

  const parts = [];
  const count = [0, 0, 0, 0, 0, 0, 0];
  // a piece of the build tied to one step; `until` = the step it leaves at
  const part = (stage, { from = "drop", until = 99, crane = false } = {}) => {
    const g = new THREE.Group();
    const batches = new Map();
    const P = {
      g,
      b(m, geo) { const k = m.uuid + (geo ? geo.uuid : ""); if (!batches.has(k)) batches.set(k, new Batch(m, geo)); return batches.get(k); },
      c(m) { return P.b(m, CYL); },
      add(o) { o.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } }); g.add(o); return o; },
      done() {
        for (const bt of batches.values()) if (bt.list.length) g.add(bt.build());
        parts.push({ obj: g, stage, until, from, crane, idx: count[stage]++, base: g.position.clone(), t: 0 });
        g.visible = false;
        scene.add(g);
        return g;
      },
    };
    return P;
  };
  const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; };

  // a flat wall with openings; runs from a to b (x,z), extruded outward
  const wall = (a, b, h, holes, m, depth = 0.4, out = 0.55, base = 0, topShape = null) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), rot = Math.atan2(-dz, dx);
    const s = new THREE.Shape();
    if (topShape) topShape(s, len); else { s.moveTo(0, 0); s.lineTo(len, 0); s.lineTo(len, h); s.lineTo(0, h); s.closePath(); }
    holes.forEach(([u0, v0, u1, v1]) => { const p = new THREE.Path(); p.moveTo(u0, v0); p.lineTo(u1, v0); p.lineTo(u1, v1); p.lineTo(u0, v1); p.closePath(); s.holes.push(p); });
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
    const o = new THREE.Mesh(g, m);
    const nx = Math.sin(rot), nz = Math.cos(rot);
    o.position.set(a[0] + nx * out, base, a[1] + nz * out);
    o.rotation.y = rot;
    return o;
  };

  /* ---------- the building's numbers ---------- */
  const W = 84, D = 54, X = W / 2, Z = D / 2;
  const L2 = 15, ROOF = 28, PAR = 31.5;
  const XS = [-42, -21, 0, 21, 42], ZS = [-27, -9, 9, 27];

  /* ================= ground & site ================= */
  const ground = mesh(new THREE.CircleGeometry(700, 72), mat.ground, 0, -0.62, 0);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const grid = new THREE.GridHelper(900, 180, 0xb4bec8, 0xb4bec8);
  grid.material.transparent = true; grid.material.opacity = 0.05; grid.position.y = -0.6;
  scene.add(grid);

  /* ================= 01 site work & utilities ================= */
  { const p = part(0, { from: "rise" }); p.b(mat.soil).box(150, 0.2, 112, 0, -0.52, 6); p.done(); }
  { // survey stakes & string lines
    const p = part(0, { until: 2 });
    const corners = [[-X - 4, Z + 4], [X + 4, Z + 4], [X + 4, -Z - 4], [-X - 4, -Z - 4]];
    corners.forEach(([x, z]) => {
      p.b(mat.orange).box(0.4, 3.4, 0.4, x, 1.1, z);
      p.b(mat.lumber).box(5, 0.6, 0.2, x - Math.sign(x) * 2.5, 2.4, z).box(0.2, 0.6, 5, x, 2.4, z - Math.sign(z) * 2.5);
    });
    const line = new THREE.LineBasicMaterial({ color: 0xf47b20 });
    const sl = (q, r) => p.g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(q), V(r)]), line));
    sl([-X - 6, 2.3, Z], [X + 6, 2.3, Z]); sl([-X - 6, 2.3, -Z], [X + 6, 2.3, -Z]);
    sl([X, 2.3, Z + 6], [X, 2.3, -Z - 6]); sl([-X, 2.3, Z + 6], [-X, 2.3, -Z - 6]);
    p.done();
  }
  { // utility trench to the street with sewer and water lines, spoil pile alongside
    const p = part(0, { until: 6 });
    p.b(mat.soilDark).box(4, 0.12, 78, -30, -0.44, 66);
    p.c(mat.sewer).rod([-30.6, -0.1, Z + 1], [-30.6, -0.1, 105], 0.55);
    p.c(mat.water).rod([-29.2, -0.05, Z + 1], [-29.2, -0.05, 105], 0.32);
    for (let z = Z + 6; z < 104; z += 7) {
      const s = mesh(new THREE.IcosahedronGeometry(2.2, 1), mat.soil, -35.5 + Math.random(), -0.4, z);
      s.scale.set(1.3, 0.55, 1.6); p.add(s);
    }
    p.done();
  }
  // excavator (leaves when the steel goes up); the boom moves
  let boom = null;
  {
    const p = part(0, { until: 2 });
    const ex = new THREE.Group();
    const add = (o) => { o.castShadow = o.receiveShadow = true; ex.add(o); return o; };
    add(mesh(new THREE.BoxGeometry(3, 2.2, 13), mat.rubber, -3.2, 1.1, 0));
    add(mesh(new THREE.BoxGeometry(3, 2.2, 13), mat.rubber, 3.2, 1.1, 0));
    add(mesh(new THREE.BoxGeometry(5.6, 1, 4), mat.steelDark, 0, 2.6, 0));
    const house = add(mesh(new THREE.BoxGeometry(8.5, 3.6, 10), mat.yellow, 0, 4.9, -1));
    add(mesh(new THREE.BoxGeometry(3.6, 4, 4.2), mat.yellow, -2.2, 8.3, 2));
    add(mesh(new THREE.BoxGeometry(3.7, 2.6, 4), mat.cabGlass, -2.2, 8.6, 2.15));
    add(mesh(new THREE.BoxGeometry(8.6, 2.4, 3), mat.steelDark, 0, 5, -6.4));
    boom = new THREE.Group(); boom.position.set(1.4, 6, 2.5); ex.add(boom);
    const b1 = mesh(new THREE.BoxGeometry(1.3, 1.6, 15), mat.yellow, 0, 3.2, 6.6); b1.rotation.x = -0.45; b1.castShadow = true; boom.add(b1);
    const stick = new THREE.Group(); stick.position.set(0, 6.4, 13.4); boom.add(stick);
    const s1 = mesh(new THREE.BoxGeometry(1, 1.2, 10), mat.yellow, 0, -3.6, 2.4); s1.rotation.x = 1.15; s1.castShadow = true; stick.add(s1);
    const bucket = mesh(new THREE.BoxGeometry(3, 2.2, 2.4), mat.steelDark, 0, -7.6, 4.4); bucket.castShadow = true; stick.add(bucket);
    void house;
    ex.position.set(-37, -0.6, 82); ex.rotation.y = 0.35;
    p.add(ex);
    p.done();
  }
  { // construction fence around the building pad
    const p = part(0, { until: 6 });
    const fx = 66, fz0 = -50, fz1 = 46, fh = 7;
    const side = (a, b) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const geo = new THREE.PlaneGeometry(len, fh);
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.2, uv.getY(i) * fh / 1.2);
      const f = mesh(geo, mat.fence, (a[0] + b[0]) / 2, fh / 2 - 0.5, (a[1] + b[1]) / 2);
      f.rotation.y = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); p.g.add(f);
      for (let t = 0; t <= len; t += 10) { const k = t / len; p.c(mat.pipe).rod([a[0] + (b[0] - a[0]) * k, -0.6, a[1] + (b[1] - a[1]) * k], [a[0] + (b[0] - a[0]) * k, fh - 0.4, a[1] + (b[1] - a[1]) * k], 0.18); }
    };
    side([-fx, fz1], [-24, fz1]); side([-16, fz1], [fx, fz1]); side([fx, fz1], [fx, fz0]); side([fx, fz0], [-fx, fz0]); side([-fx, fz0], [-fx, fz1]);
    p.done();
  }
  { // job trailer
    const p = part(0, { until: 6 });
    p.b(mat.white).box(32, 9, 10, 88, 4.2, 22);
    p.b(mat.cabGlass).box(4, 2.6, 0.2, 80, 5.2, 27.1).box(4, 2.6, 0.2, 90, 5.2, 27.1).box(4, 2.6, 0.2, 98, 5.2, 27.1);
    p.b(mat.steelDark).box(3, 6.6, 0.2, 85, 3.2, 27.1).box(32.2, 0.5, 10.2, 88, 8.9, 22);
    p.b(mat.steel).box(5, 1.2, 4, 85, 0, 29.4).box(5, 0.6, 2, 85, 1.1, 28.4);
    p.done();
  }
  { // WGC job sign facing the street
    const p = part(0, { until: 6 });
    p.b(mat.lumber).box(0.6, 10, 0.6, -10, 4.4, 108).box(0.6, 10, 0.6, 10, 4.4, 108);
    const sign = mesh(new THREE.PlaneGeometry(22, 11), mat.sign, 0, 7.4, 108.35);
    p.add(sign);
    p.b(mat.band).box(22.4, 11.4, 0.3, 0, 7.4, 108.1);
    p.done();
  }

  /* ================= 02 foundations ================= */
  { // formwork & grade beams
    const p = part(1, { until: 2 });
    p.b(mat.lumber).box(W + 2, 1.2, 0.3, 0, -0.1, Z + 0.9).box(W + 2, 1.2, 0.3, 0, -0.1, -Z - 0.9).box(0.3, 1.2, D + 2, X + 0.9, -0.1, 0).box(0.3, 1.2, D + 2, -X - 0.9, -0.1, 0);
    p.done();
  }
  { // spread footings with anchor bolts at every column
    const p = part(1);
    XS.forEach((x) => ZS.forEach((z) => {
      p.b(mat.concrete).box(6, 1, 6, x, -0.5, z);
      [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(([a, c]) => p.c(mat.steelDark).rod([x + a, -0.2, z + c], [x + a, 0.55, z + c], 0.08));
    }));
    p.b(mat.concrete).box(W, 0.9, 1.4, 0, -0.5, Z).box(W, 0.9, 1.4, 0, -0.5, -Z).box(1.4, 0.9, D, X, -0.5, 0).box(1.4, 0.9, D, -X, -0.5, 0);
    p.done();
  }
  { // rebar mat
    const p = part(1);
    for (let x = -X + 1.5; x <= X - 1.5; x += 2) p.b(mat.rebar).box(0.14, 0.14, D - 2, x, -0.28, 0);
    for (let z = -Z + 1.5; z <= Z - 1.5; z += 2) p.b(mat.rebar).box(W - 2, 0.14, 0.14, 0, -0.22, z);
    p.done();
  }
  { const p = part(1, { from: "grow" }); p.b(mat.concrete).box(W + 1.4, 0.55, D + 1.4, 0, -0.28, 0); p.done(); }

  /* ================= 03 steel structure ================= */
  const ibeamX = (b, x0, x1, y, z, d = 1.4, f = 0.75) => { const L = x1 - x0, cx = (x0 + x1) / 2; b.box(L, 0.09, f, cx, y - 0.05, z).box(L, 0.09, f, cx, y - d + 0.05, z).box(L, d - 0.1, 0.07, cx, y - d / 2, z); };
  const ibeamZ = (b, z0, z1, y, x, d = 1.2, f = 0.65) => { const L = z1 - z0, cz = (z0 + z1) / 2; b.box(f, 0.09, L, x, y - 0.05, cz).box(f, 0.09, L, x, y - d + 0.05, cz).box(0.07, d - 0.1, L, x, y - d / 2, cz); };
  { // columns
    const p = part(2);
    XS.forEach((x) => ZS.forEach((z) => {
      const b = p.b(mat.steel);
      b.box(0.85, ROOF, 0.09, x, ROOF / 2, z - 0.4).box(0.85, ROOF, 0.09, x, ROOF / 2, z + 0.4).box(0.07, ROOF, 0.72, x, ROOF / 2, z);
      p.b(mat.steelDark).box(1.7, 0.12, 1.7, x, 0.06, z).box(1.2, 0.1, 1.2, x, ROOF + 0.05, z);
    }));
    p.done();
  }
  const floorFraming = (y, stage, craneLast = false) => {
    { const p = part(stage); const b = p.b(mat.steel); ZS.forEach((z) => ibeamX(b, -X, X, y, z)); XS.forEach((x) => ibeamZ(b, -Z, Z, y, x)); p.done(); }
    for (let r = 0; r < 3; r++) { // bar joists, one bay row at a time
      const p = craneLast && r === 2 ? part(stage, { crane: true, from: "place" }) : part(stage); const b = p.b(mat.joist);
      const z0 = ZS[r] + 0.4, z1 = ZS[r + 1] - 0.4, dep = 1.5;
      for (let x = -X + 2.5; x < X - 1; x += 4.2) {
        if (XS.some((cx) => Math.abs(cx - x) < 0.8)) continue;
        b.box(0.32, 0.18, z1 - z0, x, y - 0.12, (z0 + z1) / 2).box(0.32, 0.16, z1 - z0 - 1.4, x, y - dep, (z0 + z1) / 2);
        let up = true;
        for (let z = z0 + 0.7; z < z1 - 0.7; z += 1.6) { const zn = Math.min(z + 1.6, z1 - 0.7); b.beam([x, up ? y - dep : y - 0.12, z], [x, up ? y - 0.12 : y - dep, zn], 0.09); up = !up; }
      }
      p.done();
    }
  };
  floorFraming(L2, 2);
  { // second-floor deck and concrete topping
    const p = part(2);
    p.b(mat.deck).box(W + 1, 0.16, D + 1, 0, L2 + 0.08, 0);
    p.b(mat.concreteLight).box(W + 0.6, 0.38, D + 0.6, 0, L2 + 0.36, 0);
    p.done();
  }
  floorFraming(ROOF, 2, true);
  { // X-bracing in the end bays
    const p = part(2); const b = p.c(mat.steelDark), r = 0.1;
    [[-X, -21], [21, X]].forEach(([x0, x1]) => { [[0, L2], [L2, ROOF]].forEach(([y0, y1]) => { b.rod([x0, y0 + 0.5, -Z], [x1, y1 - 1, -Z], r).rod([x1, y0 + 0.5, -Z], [x0, y1 - 1, -Z], r); }); });
    [[-9, 9]].forEach(([z0, z1]) => [-X, X].forEach((x) => [[0, L2], [L2, ROOF]].forEach(([y0, y1]) => { b.rod([x, y0 + 0.5, z0], [x, y1 - 1, z1], r).rod([x, y0 + 0.5, z1], [x, y1 - 1, z0], r); })));
    p.done();
  }
  { // masonry stair & elevator core (rises above the roof as a penthouse)
    const p = part(2, { from: "grow" });
    p.b(mat.block).box(11, ROOF + 6, 9, 34, (ROOF + 6) / 2, -20.5);
    p.done();
  }
  // tower crane: picks material from the laydown yard behind the building and sets it on the structure
  const CR = { x: -58, z: -40, H: 74 };
  const HOOK_Y = CR.H + 1.6;             // world height of the trolley sheave
  const PICK = { x: -12, z: -41, y: 0.9 }; // laydown yard pick spot (load rests on dunnage)
  // where each step's load is set: steel on the top floor, a rooftop unit, wall panels, glass
  // where each crane step's last piece goes (y = underside of the load when set)
  const DROP = {
    2: { x: 0, z: 18, y: ROOF - 1.6 },  // last row of roof joists
    3: { x: -2, z: -8, y: ROOF + 1.2 }, // middle rooftop unit onto its curb
    4: { x: 24, z: -31.5, y: 0 },       // back-wall panels at the foot of the wall
    5: { x: -28, z: 32, y: 0 },         // glass crates at the storefront
  };
  const CLEAR = 42;                      // load bottom height while swinging, clear of the parapet and penthouse
  let jib = null, trolley = null, rig = null, cable = null;
  const loads = {};
  {
    const p = part(1, { until: 6 });
    const cx = CR.x, cz = CR.z, H = CR.H, s = 2.6;
    const lat = p.b(mat.orange);
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lat.box(0.45, H, 0.45, cx + a * s, H / 2 - 0.6, cz + c * s);
    for (let y = 0; y < H - 4; y += 5) {
      const faces = [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]];
      faces.forEach(([[a0, c0], [a1, c1]], i) => { const yy = y + (i % 2 ? 2.5 : 0); lat.beam([cx + a0 * s, yy, cz + c0 * s], [cx + a1 * s, yy + 5, cz + c1 * s], 0.22).beam([cx + a0 * s, yy, cz + c0 * s], [cx + a1 * s, yy, cz + c1 * s], 0.2); });
    }
    p.b(mat.concrete).box(14, 2, 14, cx, -0.1, cz);
    jib = new THREE.Group(); jib.position.set(cx, H - 0.6, cz);
    const J = new Batch(mat.orange);
    J.box(7, 2.5, 7, 0, 1, 0); // slewing unit
    for (const sgn of [-1, 1]) { J.box(98, 0.35, 0.35, 45, 2.6, sgn * 1.4).box(42, 0.35, 0.35, -24, 2.6, sgn * 1.6); }
    J.box(98, 0.35, 0.35, 45, 5.4, 0);
    for (let x = -42; x < 93; x += 4) { J.beam([x, 2.6, -1.4], [x + 4, 5.4, 0], 0.18).beam([x, 2.6, 1.4], [x + 4, 5.4, 0], 0.18).beam([x, 2.6, -1.4], [x, 2.6, 1.4], 0.16); }
    J.beam([-1.5, 2.6, 0], [0, 16, 0], 0.5).beam([1.5, 2.6, 0], [0, 16, 0], 0.5);
    jib.add(J.build());
    const lines = new THREE.LineBasicMaterial({ color: 0x9aa1a9 });
    jib.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V([0, 16, 0]), V([70, 5.6, 0])]), lines));
    jib.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V([0, 16, 0]), V([-40, 3, 0])]), lines));
    const cw = new Batch(mat.concrete); for (let i = 0; i < 4; i++) cw.box(2, 4.5, 4.5, -38 + i * 2.2, 0.4, 0); jib.add(cw.build());
    const cab = mesh(new THREE.BoxGeometry(3.6, 3.6, 3.6), mat.white, 2.5, -0.8, 4.2); cab.castShadow = true; jib.add(cab);
    trolley = new THREE.Group(); trolley.position.set(55, 2.2, 0); jib.add(trolley);
    trolley.add(mesh(new THREE.BoxGeometry(2.6, 0.8, 3), mat.steelDark));
    // hoist cable: two points, the lower one moves with the hook
    cable = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([V([-0.3, 0, 0]), V([-0.3, -1, 0]), V([0.3, 0, 0]), V([0.3, -1, 0])]), lines);
    trolley.add(cable);
    rig = new THREE.Group(); trolley.add(rig); // rig origin = centre of the hook block
    const block = mesh(new THREE.BoxGeometry(1.5, 2.2, 1.1), mat.yellow); block.castShadow = true; rig.add(block);
    rig.add(mesh(new THREE.TorusGeometry(0.45, 0.14, 6, 12, Math.PI * 1.4), mat.steelDark, 0, -1.5, 0));
    // each load hangs from slings off the hook; `bottom` = its underside below the block centre
    const sling = (pts) => new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts.flatMap((q) => [V([0, -1.8, 0]), V(q)])), lines);
    const mk = (bottom, build, pts) => { const g = new THREE.Group(); build(g); g.add(sling(pts)); g.userData.bottom = bottom; g.visible = false; g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); rig.add(g); return g; };
    loads[2] = mk(-7.2, (g) => { const b = new Batch(mat.steel); for (const y of [-6.9, -6.2]) for (const x of [-0.75, 0, 0.75]) b.box(0.62, 0.62, 21, x, y, 0); g.add(b.build()); }, [[0, -5.9, -7], [0, -5.9, 7]]);
    loads[3] = mk(-10.4, (g) => { g.add(mesh(new THREE.BoxGeometry(8.4, 4.2, 6), mat.rtu, 0, -8.3, 0)); g.add(mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.4, 14), mat.fan, 1.8, -6, 0)); }, [[-4, -6.2, -2.8], [4, -6.2, -2.8], [-4, -6.2, 2.8], [4, -6.2, 2.8]]);
    loads[4] = mk(-7.6, (g) => { g.add(mesh(new THREE.BoxGeometry(22, 1.6, 3.4), mat.panel, 0, -6.8, 0)); g.add(mesh(new THREE.BoxGeometry(0.8, 0.4, 3.8), mat.lumber, -8, -7.4, 0)); g.add(mesh(new THREE.BoxGeometry(0.8, 0.4, 3.8), mat.lumber, 8, -7.4, 0)); }, [[-8, -6, 0], [8, -6, 0]]);
    loads[5] = mk(-11.6, (g) => { g.add(mesh(new THREE.BoxGeometry(4, 6, 10), mat.lumber, 0, -8.6, 0)); g.add(mesh(new THREE.BoxGeometry(4.1, 0.5, 10.1), mat.steelDark, 0, -6.3, 0)); }, [[-2, -5.6, -5], [2, -5.6, -5], [-2, -5.6, 5], [2, -5.6, 5]]);
    p.add(jib);
    p.done();
  }
  { // laydown yard: dunnage, steel bundles, wall panel stacks, rooftop units waiting, glass crates
    const p = part(1, { until: 6 });
    const { x, z } = PICK;
    for (const dz of [-8, 0, 8]) p.b(mat.lumber).box(30, 0.5, 0.9, x + 4, -0.3, z + dz);
    for (const [dx, h] of [[-8, 2], [-4.5, 1.4]]) for (let i = 0; i < 3; i++) p.b(mat.steel).box(0.62, 0.62, 21, x + dx + i * 0.75, -0.05 + 0.62 * h - 0.3, z);
    p.b(mat.panel).box(3.4, 2.4, 22, x + 8, 1.1, z);
    p.b(mat.rtu).box(8.4, 4.2, 6, x + 16, 2, z - 2);
    p.b(mat.lumber).box(4, 6, 10, x + 21, 2.9, z + 3);
    p.done();
  }
  /* ================= 04 roof ================= */
  { const p = part(3); p.b(mat.roofDeck).box(W + 1, 0.16, D + 1, 0, ROOF + 0.08, 0); p.done(); }
  { const p = part(3, { from: "grow" }); p.b(mat.membrane).box(W + 0.6, 0.35, D + 0.6, 0, ROOF + 0.34, 0); p.done(); }
  const rtu = (p, x, z) => {
      p.b(mat.steelDark).box(9, 0.8, 6.6, x, ROOF + 0.9, z);
      p.b(mat.rtu).box(8.4, 4.2, 6, x, ROOF + 3.3, z).box(3, 1.2, 6, x - 4.2, ROOF + 2, z);
      p.c(mat.fan).box(2.6, 0.4, 2.6, x + 1.8, ROOF + 5.55, z - 1.3).box(2.6, 0.4, 2.6, x + 1.8, ROOF + 5.55, z + 1.4);
      p.b(mat.duct).box(2, 2, 2, x - 1.8, ROOF + 1.6, z);
  };
  { const p = part(3, { crane: true, from: "place" }); rtu(p, -2, -8); p.done(); } // set by the crane
  { // rooftop units, curbs, hatch, drains
    const p = part(3);
    rtu(p, -24, 6); rtu(p, 16, 8);
    p.b(mat.steelDark).box(3, 1, 3, 20, ROOF + 0.9, -16).box(1.2, 0.3, 1.2, -30, ROOF + 0.55, -14).box(1.2, 0.3, 1.2, 30, ROOF + 0.55, 14);
    p.done();
  }

  /* ================= 05 envelope & MEP ================= */
  { // MEP rough-ins: duct trunks, sprinkler mains & branches, conduit, switchgear, risers
    const p = part(4);
    for (const y of [L2, ROOF]) {
      p.b(mat.duct).box(W - 12, 2.2, 3.4, 0, y - 3.4, -1);
      for (const x of [-31, -10, 10, 31]) p.b(mat.duct).box(1.8, 1.4, D - 12, x, y - 3.2, 0);
      for (const z of [-15, 15]) {
        p.c(mat.pipe).rod([-X + 2, y - 2.1, z], [X - 2, y - 2.1, z], 0.32);
        for (let x = -X + 5; x < X - 3; x += 10) p.c(mat.pipe).rod([x, y - 2.1, z - 7], [x, y - 2.1, z + 7], 0.14);
      }
    }
    p.b(mat.gear).box(9, 7.5, 2.6, -30, 3.75, -Z + 2.4);
    for (let i = 0; i < 6; i++) p.c(mat.conduit).rod([-33.5 + i * 1.2, 7.5, -Z + 2.4], [-33.5 + i * 1.2, L2 - 0.4, -Z + 2.4], 0.12);
    p.c(mat.water).rod([27, 0, -15], [27, ROOF, -15], 0.25);
    p.c(mat.sewer).rod([28.2, 0, -15], [28.2, ROOF + 3, -15], 0.35);
    p.done();
  }
  { // back wall: insulated metal panels with overhead doors and a man door (panels set by the crane)
    const p = part(4, { crane: true, from: "grow" });
    p.add(wall([X, -Z], [-X, -Z], PAR, [[12, 0.05, 24, 14], [30, 0.05, 42, 14], [60, 0.05, 64, 8]], mat.panel));
    p.done();
  }
  { // side walls with ribbon windows on both floors
    const p = part(4);
    const holes = [[4, 4.5, D - 4, 11.5], [4, 18, D - 4, 25]];
    p.add(wall([X, Z], [X, -Z], PAR, holes, mat.panel));
    p.add(wall([-X, -Z], [-X, Z], PAR, holes, mat.panel));
    p.done();
  }
  { // front: stone piers, entrance tower, floor band, parapet
    const p = part(4);
    p.b(mat.stone).box(5, PAR, 2.2, -X + 2, PAR / 2, Z + 1.1).box(5, PAR, 2.2, X - 2, PAR / 2, Z + 1.1);
    p.b(mat.stone).box(12, PAR + 6, 3, -10, (PAR + 6) / 2, Z + 1.5);
    p.b(mat.band).box(W, 3.2, 1.6, 0, L2 + 0.6, Z + 0.8).box(W, PAR - ROOF + 0.5, 1.6, 0, ROOF + (PAR - ROOF) / 2, Z + 0.8);
    p.done();
  }

  /* ================= 06 storefront, glazing & finishes ================= */
  { // curtain wall: glass with mullions, two stories (glass brought by the crane)
    const p = part(5, { crane: true, from: "place" });
    const spans = [[-X + 4.5, -16], [-4, X - 4.5]];
    for (const [x0, x1] of spans) for (const [y0, y1] of [[0.4, L2 - 1], [L2 + 2.2, ROOF - 0.2]]) {
      p.b(mat.glass).box(x1 - x0, y1 - y0, 0.15, (x0 + x1) / 2, (y0 + y1) / 2, Z + 0.9);
      for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / Math.round((x1 - x0) / 5)) p.b(mat.mullion).box(0.28, y1 - y0, 0.5, x, (y0 + y1) / 2, Z + 1.05);
      for (const y of [y0, y1, y0 + (y1 - y0) * 0.62]) p.b(mat.mullion).box(x1 - x0, 0.28, 0.5, (x0 + x1) / 2, y, Z + 1.05);
    }
    // entrance doors in the tower
    p.b(mat.glass).box(8, 9, 0.2, -10, 4.6, Z + 3.1);
    p.b(mat.mullion).box(8.4, 0.4, 0.4, -10, 9.2, Z + 3.2).box(0.35, 9, 0.4, -10, 4.6, Z + 3.2).box(0.35, 9, 0.4, -14, 4.6, Z + 3.2).box(0.35, 9, 0.4, -6, 4.6, Z + 3.2);
    p.done();
  }
  { // ribbon window glazing on the sides
    const p = part(5);
    for (const x of [X + 0.75, -X - 0.75]) for (const [y0, y1] of [[4.5, 11.5], [18, 25]]) {
      p.b(mat.glass).box(0.15, y1 - y0, D - 8, x, (y0 + y1) / 2, 0);
      for (let z = -Z + 4; z <= Z - 4 + 0.01; z += (D - 8) / 9) p.b(mat.mullion).box(0.45, y1 - y0, 0.26, x, (y0 + y1) / 2, z);
      p.b(mat.mullion).box(0.45, 0.26, D - 8, x, y0, 0).box(0.45, 0.26, D - 8, x, y1, 0);
    }
    p.done();
  }
  { // entrance canopy with lit soffit, coping, overhead doors, downspouts, wall packs, sign band
    const p = part(5);
    p.b(mat.band).box(22, 1.2, 10, -10, 12.4, Z + 6.5);
    p.b(mat.lamp).box(18, 0.1, 7, -10, 11.75, Z + 6.5);
    p.c(mat.steelDark).rod([-19, -0.3, Z + 10.5], [-19, 12, Z + 10.5], 0.28).rod([-1, -0.3, Z + 10.5], [-1, 12, Z + 10.5], 0.28);
    p.b(mat.band).box(10, 2.2, 0.4, -10, PAR + 2.4, Z + 3.1);
    p.b(mat.orange).box(10, 0.18, 0.45, -10, PAR + 1.15, Z + 3.15);
    p.b(mat.steelDark).box(W + 2, 0.4, 2.2, 0, PAR + 0.2, Z + 0.7).box(W + 2, 0.4, 1.4, 0, PAR + 0.2, -Z - 0.4).box(1.4, 0.4, D + 2, X + 0.6, PAR + 0.2, 0).box(1.4, 0.4, D + 2, -X - 0.6, PAR + 0.2, 0);
    p.b(mat.roll).box(12, 14, 0.3, X - 18, 7, -Z - 0.8).box(12, 14, 0.3, X - 36, 7, -Z - 0.8);
    p.b(mat.steelDark).box(4, 7.9, 0.25, X - 62, 3.95, -Z - 0.8);
    for (const x of [-X + 6, -X + 50, X - 6]) p.b(mat.steelDark).box(0.6, PAR - 1, 0.6, x, (PAR - 1) / 2, -Z - 1.1);
    for (const x of [-30, 0, 30]) p.b(mat.lamp).box(1.2, 0.7, 0.6, x, 16, -Z - 1.1);
    p.done();
  }

  /* ================= 07 site finishes & closeout ================= */
  { // parking lot, curbs, sidewalk, striping
    const p = part(6, { from: "rise" });
    p.b(mat.asphalt).box(148, 0.14, 62, 0, -0.5, 72);
    p.b(mat.concreteLight).box(W + 14, 0.3, 9, 0, -0.4, Z + 5.5).box(10, 0.3, 22, -10, -0.42, Z + 12);
    p.b(mat.concrete).box(148, 0.5, 0.8, 0, -0.3, 41).box(148, 0.5, 0.8, 0, -0.3, 103).box(0.8, 0.5, 62, -74, -0.3, 72).box(0.8, 0.5, 62, 74, -0.3, 72);
    for (const z0 of [43, 85]) for (let x = -66; x <= 66; x += 9.5) { if (Math.abs(x) < 6) continue; p.b(mat.stripe).box(0.35, 0.04, 16, x, -0.41, z0 + 8); }
    p.b(mat.stripe).box(132, 0.04, 0.35, 0, -0.41, 59.5).box(132, 0.04, 0.35, 0, -0.41, 84.5);
    p.b(mat.concrete).box(10, 0.6, 3, 0, -0.25, 51).box(10, 0.6, 3, 0, -0.25, 93);
    p.done();
  }
  { // light poles
    const p = part(6);
    for (const [x, z] of [[-50, 72], [-17, 72], [17, 72], [50, 72]]) {
      p.c(mat.steelDark).rod([x, -0.5, z], [x, 24, z], 0.3);
      p.b(mat.steelDark).box(5, 0.5, 1.2, x, 24, z);
      p.b(mat.lamp).box(1.6, 0.2, 1.4, x - 1.8, 23.7, z).box(1.6, 0.2, 1.4, x + 1.8, 23.7, z);
    }
    p.done();
  }
  { // parked cars
    const p = part(6);
    const spots = [[-56.5, 51, 0], [-37.5, 51, 3], [-28, 51, 2], [23.5, 51, 1], [42.5, 51, 4], [-47, 93, 5], [-9.5, 93, 6], [33, 93, 0], [61.5, 93, 2]];
    spots.forEach(([x, z, c], i) => {
      const car = new THREE.Group();
      const body = mesh(new THREE.BoxGeometry(6.2, 1.9, 14.2), CAR[c], 0, 1.75, 0);
      const cabin = mesh(new THREE.BoxGeometry(5.6, 1.7, 7.4), mat.cabGlass, 0, 3.5, -0.6);
      car.add(body, cabin);
      for (const [a, b] of [[-3, 4.6], [3, 4.6], [-3, -4.6], [3, -4.6]]) { const w = mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.8, 16), mat.rubber, a, 1.05, b); w.rotation.z = Math.PI / 2; car.add(w); }
      car.position.set(x, -0.45, z); car.rotation.y = (i % 2 ? Math.PI : 0) + (Math.random() - 0.5) * 0.05;
      p.add(car);
    });
    p.done();
  }
  { // trees and planting
    const p = part(6);
    const tree = (x, z, s) => {
      p.b(mat.trunk).box(0.8 * s, 7 * s, 0.8 * s, x, 3 * s - 0.5, z);
      const c1 = mesh(new THREE.IcosahedronGeometry(4.2 * s, 1), mat.plant2, x, 8.5 * s, z); c1.scale.y = 0.85; p.add(c1);
      const c2 = mesh(new THREE.IcosahedronGeometry(3 * s, 1), mat.plant, x + 1.2 * s, 11 * s, z - 0.6 * s); p.add(c2);
    };
    [[-70, 112], [-35, 112], [0, 112], [35, 112], [70, 112], [0, 51], [0, 93], [-58, 36], [58, 36], [-80, 10], [80, -10]].forEach(([x, z], i) => tree(x, z, i < 5 ? 1.1 : 0.9));
    for (let x = -X + 6; x < X - 4; x += 6) { if (Math.abs(x + 10) < 8) continue; const s = mesh(new THREE.IcosahedronGeometry(1.4, 1), x % 12 ? mat.plant : mat.plant2, x, 0.3, Z + 9.6); s.scale.y = 0.75; p.add(s); }
    p.done();
  }
  const glowLight = new THREE.PointLight(0xffd6a0, 0, 60, 1.6);
  glowLight.position.set(-10, 10, Z + 7);
  scene.add(glowLight);


  /* ================= the crew: people at work in every step ================= */
  // Simple figures (feet at the origin, facing +z, about 6 ft tall) with hips, shoulders and knees that move.
  const crew = [];
  const PG = {
    leg: new THREE.BoxGeometry(0.42, 2.9, 0.5), torso: new THREE.BoxGeometry(1.35, 2.2, 0.8),
    arm: new THREE.BoxGeometry(0.32, 2.05, 0.38), head: new THREE.SphereGeometry(0.42, 12, 10),
    hat: new THREE.SphereGeometry(0.52, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), brim: new THREE.CylinderGeometry(0.66, 0.66, 0.08, 14),
    stripe: new THREE.BoxGeometry(1.38, 0.16, 0.82), boot: new THREE.BoxGeometry(0.46, 0.35, 0.8),
  };
  const PM = {
    vest: [M(0xc9e33a, { roughness: 0.6, emissive: 0xc9e33a, emissiveIntensity: 0.35 }), M(0xf47b20, { roughness: 0.6, emissive: 0xf47b20, emissiveIntensity: 0.3 })],
    shirt: M(0x3a4552), pants: [M(0x2c3440), M(0x4a4035), M(0x34495e)], boot: M(0x3b2a1e),
    skin: [M(0x8d5a3b), M(0xc68b59), M(0xe0ac84), M(0x5d3a24)],
    hat: [M(0xf4f4f2, { roughness: 0.4 }), M(0xf2c230, { roughness: 0.4 }), M(0xf47b20, { roughness: 0.4 }), M(0x2f6bff, { roughness: 0.4 })],
    reflect: M(0xdfe3e6, { metalness: 0.6, roughness: 0.3 }),
    suit: M(0x2b2f34), shirtW: M(0xe8eaec),
  };
  let pid = 0;
  const person = ({ vest = pid % 2, hat = pid % 3, skin = pid % 4, pants = pid % 3, noVest = false } = {}) => {
    pid++;
    const P = { root: new THREE.Group() };
    const add = (parent, geo, m, x, y, z) => { const o = mesh(geo, m, x, y, z); o.castShadow = true; parent.add(o); return o; };
    const leg = (x) => { const g = new THREE.Group(); g.position.set(x, 3, 0); add(g, PG.leg, PM.pants[pants], 0, -1.45, 0); add(g, PG.boot, PM.boot, 0, -2.85, 0.12); P.root.add(g); return g; };
    P.legL = leg(-0.33); P.legR = leg(0.33);
    P.body = new THREE.Group(); P.body.position.y = 3; P.root.add(P.body);
    add(P.body, PG.torso, noVest ? PM.shirtW : PM.vest[vest], 0, 1.1, 0);
    if (!noVest) { add(P.body, PG.stripe, PM.reflect, 0, 0.75, 0); add(P.body, PG.stripe, PM.reflect, 0, 1.45, 0); }
    add(P.body, PG.head, PM.skin[skin], 0, 2.68, 0);
    if (!noVest) { add(P.body, PG.hat, PM.hat[hat], 0, 2.82, 0); add(P.body, PG.brim, PM.hat[hat], 0, 2.84, 0.08); }
    const arm = (x) => { const g = new THREE.Group(); g.position.set(x, 2.05, 0); add(g, PG.arm, noVest ? PM.suit : PM.shirt, 0, -0.95, 0); add(g, PG.head, PM.skin[skin], 0, -2.0, 0).scale.setScalar(0.42); P.body.add(g); return g; };
    P.armL = arm(-0.86); P.armR = arm(0.86);
    return P;
  };
  // add a worker to a step: pos [x, y, z], facing (radians), what they're doing; `walk` = [x, z] they pace to
  const worker = (p, pos, face, act, o = {}) => {
    const P = person(o.look);
    P.root.position.set(pos[0], pos[1], pos[2]);
    P.root.rotation.y = face;
    P.root.scale.setScalar(1.35); // a touch larger than life so they read from the camera
    p.g.add(P.root);
    P.root.traverse((x) => { if (x.isMesh) x.castShadow = true; });
    crew.push({ P, act, part: p.g, a: [pos[0], pos[2]], b: o.walk, face, phase: Math.random() * 10, speed: o.speed || 2.6, prop: o.prop });
    if (o.prop) P.body.add(o.prop);
    return P;
  };
  const FL1 = 0.02, FL2 = L2 + 0.55, RF = ROOF + 0.52;
  const box = (w, h, d, m, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);

  { // 01 site work: surveyor at the total station, crew at the utility trench
    const p = part(0, { until: 2, from: "rise" });
    const sv = worker(p, [-X - 9, -0.4, Z + 10], 2.4, "look");
    void sv;
    p.c(mat.steelDark).rod([-X - 7.5, -0.5, Z + 8.5], [-X - 7.6, 4.6, Z + 8.6], 0.08).rod([-X - 8.4, -0.5, Z + 9.2], [-X - 7.6, 4.6, Z + 8.6], 0.08).rod([-X - 6.9, -0.5, Z + 9.4], [-X - 7.6, 4.6, Z + 8.6], 0.08);
    p.b(mat.yellow).box(0.8, 0.7, 0.8, -X - 7.6, 5, Z + 8.6);
    worker(p, [-32.5, -0.4, 58], Math.PI / 2, "shovel");
    worker(p, [-32.5, -0.4, 72], Math.PI / 2, "shovel");
    worker(p, [-26, -0.4, 50], 0, "walk", { walk: [-26, 92], speed: 3 });
    p.done();
  }
  { // 02 foundations: rebar crew tying the mat, a finisher walking the forms
    const p = part(1, { until: 2, from: "rise" });
    worker(p, [-22, 0, -8], 0.4, "bend");
    worker(p, [-6, 0, 10], 2.6, "bend");
    worker(p, [14, 0, -4], -1.2, "bend");
    worker(p, [30, 0, 12], 3.6, "bend");
    worker(p, [-X - 3, -0.4, -20], 0, "walk", { walk: [-X - 3, 20] });
    p.done();
  }
  { // 03 steel: ironworkers bolting connections inside, connectors walking the new floor deck
    const p = part(2, { until: 4, from: "rise" });
    worker(p, [-21 + 1.6, FL1, -9], -Math.PI / 2, "overhead");
    worker(p, [0 + 1.6, FL1, 9], -Math.PI / 2, "overhead");
    worker(p, [21 - 1.6, FL1, -9], Math.PI / 2, "overhead");
    worker(p, [-30, FL2, -4], 0, "walk", { walk: [10, -4] });
    worker(p, [12, FL2, 14], 0, "walk", { walk: [-24, 14], speed: 2.2 });
    worker(p, [30, FL2, -16], 0.6, "hammer");
    p.done();
  }
  { // 04 roof: roofers on the membrane, a tech at the rooftop unit
    const p = part(3, { until: 4, from: "rise" });
    worker(p, [-30, RF, 14], 0.3, "bend");
    worker(p, [-20, RF, 18], -0.5, "bend");
    worker(p, [10, RF, -14], 0, "walk", { walk: [10, 14], speed: 2 });
    worker(p, [-8, RF, -8], Math.PI / 2, "hammer");
    p.done();
  }
  { // 05 envelope & MEP: trades inside both floors, ductwork and sprinklers overhead, a panel carrier
    const p = part(4, { until: 6, from: "rise" });
    worker(p, [-10, FL2, -1], 0.3, "overhead");
    worker(p, [10, FL2, -15], -0.4, "overhead");
    worker(p, [-31, FL1, 4], 1.2, "overhead");
    worker(p, [-30, FL1, -Z + 5.2], Math.PI, "hammer");           // electrician at the switchgear
    worker(p, [26, FL1, -12], 0, "walk", { walk: [26, 20] });
    worker(p, [-36, FL2, 18], 0, "walk", { walk: [20, 18], speed: 2.2, prop: box(0.5, 0.5, 9, mat.pipe, 0.8, 1.5, 0.6) });
    p.done();
  }
  { // 06 storefront: glaziers carrying a pane, finishers inside
    const p = part(5, { until: 6, from: "rise" });
    const pane = box(6, 4, 0.12, mat.glass, -1.1, 1.0, 0.9);
    worker(p, [-30, -0.4, Z + 4.5], 0, "carry", { walk: [-20, Z + 4.5], speed: 1.6, prop: pane });
    worker(p, [8, FL1, 12], 2.4, "hammer");
    worker(p, [-24, FL2, 6], 0, "walk", { walk: [24, 6], speed: 2 });
    worker(p, [20, FL2, -10], -0.7, "overhead");
    p.done();
  }
  { // 07 closeout: superintendent walking the owners to the front door
    const p = part(6, { from: "rise" });
    worker(p, [-14, -0.2, Z + 12], Math.PI, "point");
    worker(p, [-11, -0.2, Z + 15], Math.PI + 0.3, "look", { look: { noVest: true, skin: 2, pants: 0 } });
    worker(p, [-8.5, -0.2, Z + 14.5], Math.PI - 0.2, "look", { look: { noVest: true, skin: 0, pants: 2 } });
    p.done();
  }

  // what each person is doing, every frame
  function crewTick(t) {
    for (const c of crew) {
      if (!c.part.visible) continue;
      const { P } = c, k = t + c.phase;
      let legs = 0, armL = 0, armR = 0, bend = 0, armLz = 0, armRz = 0;
      if (c.b) { // pace between two points, turning at each end
        const dx = c.b[0] - c.a[0], dz = c.b[1] - c.a[1], len = Math.hypot(dx, dz);
        const u = (k * c.speed) / len, f = u % 2, back = f > 1, sRaw = back ? 2 - f : f;
        const s = Math.min(1, Math.max(0, (sRaw - 0.04) / 0.92)); // brief stop at each end
        P.root.position.x = c.a[0] + dx * s; P.root.position.z = c.a[1] + dz * s;
        const want = Math.atan2(dx, dz) + (back ? Math.PI : 0);
        P.root.rotation.y += Math.atan2(Math.sin(want - P.root.rotation.y), Math.cos(want - P.root.rotation.y)) * 0.15;
        const moving = sRaw > 0.04 && sRaw < 0.96 ? 1 : 0;
        legs = Math.sin(k * c.speed * 2.4) * 0.55 * moving;
        armL = -legs * 0.8; armR = legs * 0.8;
        if (c.act === "carry") { armL = armR = -1.1; legs *= 0.6; }
        if (c.prop && c.act === "walk") { armL = armR = -0.6; }
      } else if (c.act === "bend") { bend = 0.95 + Math.sin(k * 1.3) * 0.08; armL = -0.9 + Math.sin(k * 5) * 0.25; armR = -0.9 - Math.sin(k * 5) * 0.25; }
      else if (c.act === "shovel") { const w = (Math.sin(k * 1.8) + 1) / 2; bend = 0.25 + w * 0.65; armL = -0.6 - w * 0.6; armR = -0.8 - w * 0.6; }
      else if (c.act === "overhead") { armL = -2.7 + Math.sin(k * 4) * 0.12; armR = -2.9 - Math.sin(k * 4) * 0.12; bend = -0.08; }
      else if (c.act === "hammer") { armL = -0.7; armR = -1.6 + Math.max(0, Math.sin(k * 6)) * 1.1; bend = 0.15; }
      else if (c.act === "point") { armR = -1.5 + Math.sin(k * 0.7) * 0.15; armRz = 0.2; armL = 0.1; }
      else if (c.act === "look") { armL = 0.15; armR = 0.15; P.body.rotation.y = Math.sin(k * 0.4) * 0.35; }
      P.legL.rotation.x = legs; P.legR.rotation.x = -legs;
      P.armL.rotation.x = armL; P.armR.rotation.x = armR;
      P.armL.rotation.z = armLz; P.armR.rotation.z = -armRz;
      P.body.rotation.x = bend;
      // keep feet on the floor when bending: knees give a little
      if (bend > 0.3) { P.legL.rotation.x = P.legR.rotation.x = -0.35 * bend; P.root.position.y = (c.base ??= P.root.position.y) - 0.35 * bend; }
      else if (c.base !== undefined) P.root.position.y = c.base;
    }
  }

  /* ---------- animation ---------- */
  let stage = +(document.documentElement.dataset.stage || 0);
  let changedAt = performance.now();
  document.addEventListener("wgc:stage", (e) => { stage = e.detail; changedAt = performance.now(); wake(); });
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const IN_S = 1.15, OUT_S = 0.8; // seconds a piece takes to arrive / leave
  // each step's pieces arrive one after another, spread over about 1.8 s
  parts.forEach((p) => { p.delay = (p.idx / Math.max(1, count[p.stage] - 1)) * 1.8; });

  // camera framing per step: [radius multiplier, target height]
  const FRAME = [[0.9, 2], [0.8, 2], [0.98, 16], [0.95, 14], [0.9, 12], [0.86, 12], [1.0, 8]];
  const HOME = 0.6;
  let az = HOME, pol = 1.08, userAt = -1e9, dragging = false, lastX = 0, lastY = 0, spin = 0;
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const target = new THREE.Vector3(0, 6, 18), tGoal = new THREE.Vector3();
  let rMul = FRAME[0][0];
  const el = renderer.domElement;
  // zoom: +/− buttons, pinch on touch screens, Ctrl/⌘ + scroll on desktop (a plain scroll still scrolls the page)
  let zoom = 1, zoomGoal = 1;
  const ZMIN = 0.45, ZMAX = 1.6;
  const zoomBy = (f) => { zoomGoal = Math.min(ZMAX, Math.max(ZMIN, zoomGoal * f)); userAt = performance.now(); host.closest(".hero")?.classList.add("touched"); wake(); };
  document.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => zoomBy(+b.dataset.zoom > 0 ? 0.8 : 1.25)));
  el.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(Math.exp(e.deltaY * 0.0025)); }, { passive: false });
  const touches = new Map();
  let pinch0 = 0, pinchZoom = 1;
  const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  el.addEventListener("pointerdown", (e) => {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { pinch0 = spread(); pinchZoom = zoomGoal; dragging = false; return; }
    dragging = true; lastX = e.clientX; lastY = e.clientY; el.setPointerCapture(e.pointerId); host.classList.add("grab");
    host.closest(".hero")?.classList.add("touched");
  });
  el.addEventListener("pointermove", (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && pinch0) { zoomGoal = Math.min(ZMAX, Math.max(ZMIN, pinchZoom * pinch0 / spread())); userAt = performance.now(); wake(); return; }
    if (!dragging) return;
    az -= (e.clientX - lastX) * 0.007;
    pol = Math.min(1.36, Math.max(0.6, pol - (e.clientY - lastY) * 0.004));
    lastX = e.clientX; lastY = e.clientY; userAt = performance.now(); wake();
  });
  const up = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0; dragging = false; host.classList.remove("grab"); };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);

  let shift = 0;
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // on wide screens the text sits on the left, so the building is drawn right of centre
    shift = w > 900 && w / h > 1.25 ? 0.19 : 0;
    if (shift) camera.setViewOffset(w, h, -w * shift, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(() => { resize(); wake(); }).observe(host);
  resize();

  let running = false, visible = false, last = performance.now(), dtAvg = 1 / 60;
  // if a device can't keep up, render fewer pixels instead of dropping frames
  let slowT = 0, fastT = 0, ratio = renderer.getPixelRatio();
  const adapt = (raw) => {
    if (raw > 0.024) { slowT += raw; fastT = 0; } else { fastT += raw; slowT = Math.max(0, slowT - raw * 0.25); }
    if (slowT > 1.2 && ratio > 1) { ratio = Math.max(1, ratio - 0.25); renderer.setPixelRatio(ratio); resize(); slowT = 0; }
    else if (slowT > 1.2 && renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); slowT = 0; }
  };
  const wake = () => { if (visible && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; wake(); }).observe(host);

  /* crane: follows the steps. In each crane step (03–06) it sets that step's last piece, then goes back to
     the yard and rigs the next step's material, so it is always holding what comes next. Clicking a step
     re-plans from wherever the crane is. */
  const ang = (q) => Math.atan2(-(q.z - CR.z), q.x - CR.x);
  const rad = (q) => Math.hypot(q.x - CR.x, q.z - CR.z);
  const angD = (a, b) => { const d = b - a; return Math.atan2(Math.sin(d), Math.cos(d)); };
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const placed = { 2: false, 3: false, 4: false, 5: false };
  const bottomOf = (n) => (n ? loads[n].userData.bottom : -2); // empty hook: hook tip 2 ft under the block
  const READY_LIFT = 4;                                          // load held just off the dunnage, ready to go
  const pose = { th: 0, r: 0, hy: 0 };                           // hy = hook block centre height (world)
  let carry = 2, queue = [], seg = null, prevTh = 0, swayV = 0;
  const resetCrane = () => {
    carry = 2; queue = []; seg = null;
    Object.assign(pose, { th: ang(PICK), r: rad(PICK), hy: PICK.y - bottomOf(2) + READY_LIFT });
    prevTh = pose.th;
  };
  resetCrane();

  function plan() {
    queue = []; seg = null;
    const s = stage, c = { ...pose };
    let k = carry;
    const push = (to, dur, end) => { queue.push({ to: { ...to }, dur: Math.max(0.01, dur), end }); Object.assign(c, to); };
    const moveTo = (th, r, hy) => {
      const clearHy = CLEAR - bottomOf(k);
      if (Math.abs(angD(c.th, th)) > 0.02 || Math.abs(c.r - r) > 1) {
        if (c.hy < clearHy - 0.2) push({ th: c.th, r: c.r, hy: clearHy }, 0.9 + (clearHy - c.hy) / 14);
        push({ th, r, hy: Math.max(c.hy, clearHy) }, 1.4 + Math.abs(angD(c.th, th)) * 2.8 + Math.abs(c.r - r) * 0.02);
      }
      if (Math.abs(c.hy - hy) > 0.1) push({ th, r, hy }, 0.8 + Math.abs(c.hy - hy) / 14);
    };
    // at the yard: put down whatever is on the hook and rig load n
    const rigAtYard = (n) => {
      if (k === n) return moveTo(ang(PICK), rad(PICK), PICK.y - bottomOf(n) + READY_LIFT);
      moveTo(ang(PICK), rad(PICK), PICK.y - bottomOf(k));
      if (k) { push({ ...c }, 0.6, () => { carry = null; }); k = null; }
      push({ ...c, hy: PICK.y - bottomOf(n) }, 0.9);
      push({ ...c }, 0.8, () => { carry = n; }); k = n;
      push({ ...c, hy: c.hy + READY_LIFT }, 1.1);
    };
    const deliver = (n) => {
      const d = DROP[n];
      if (k !== n) rigAtYard(n);
      moveTo(ang(d), rad(d), d.y - bottomOf(n));
      push({ ...c }, 1.0, () => {
        carry = null; placed[n] = true;
        document.dispatchEvent(new CustomEvent("wgc:crane-set", { detail: n }));
      });
      k = null;
      push({ ...c, hy: c.hy + 6 }, 1.2);
    };
    const next = (n) => (n + 1 <= 5 ? n + 1 : 0);
    if (s < 1 || s > 5) return;
    if (s >= 2 && !placed[s]) { deliver(s); if (next(s)) rigAtYard(next(s)); else moveTo(c.th, 22, 56); }
    else if (s === 1) rigAtYard(2);
    else if (next(s)) rigAtYard(next(s));
    else moveTo(c.th, 22, 56); // step 06 done: hook parked up by the mast
  }
  document.addEventListener("wgc:stage", (e) => {
    for (const n of [2, 3, 4, 5]) placed[n] = n < e.detail;
    plan();
  });
  plan();

  function craneTick(dt, t) {
    if (!jib.parent.visible) { if (queue.length || seg || carry !== 2) resetCrane(); else { pose.th = ang(PICK); } }
    else {
      if (!seg && queue.length) { const q = queue.shift(); seg = { ...q, from: { ...pose }, k: 0 }; }
      if (seg) {
        seg.k = Math.min(1, seg.k + dt / seg.dur);
        const e = ease(seg.k);
        pose.th = seg.from.th + angD(seg.from.th, seg.to.th) * e;
        pose.r = seg.from.r + (seg.to.r - seg.from.r) * e;
        pose.hy = seg.from.hy + (seg.to.hy - seg.from.hy) * e;
        if (seg.k >= 1) { const end = seg.end; seg = null; if (end) end(); }
      }
    }
    jib.rotation.y = pose.th;
    trolley.position.x = pose.r;
    rig.position.y = pose.hy - HOOK_Y;
    rig.rotation.y = -pose.th; // tag lines keep the load square to the building
    for (const n in loads) loads[n].visible = +n === carry;
    const pa = cable.geometry.attributes.position; pa.setY(1, rig.position.y + 1.1); pa.setY(3, rig.position.y + 1.1); pa.needsUpdate = true;
    // the load lags a little behind the slew and settles
    const w = dt > 0 ? angD(prevTh, pose.th) / dt : 0;
    prevTh = pose.th;
    swayV += (w - swayV) * Math.min(1, dt * 2.5);
    rig.rotation.x = Math.max(-0.08, Math.min(0.08, swayV * 0.25)) * (1 + 0.15 * Math.sin(t * 1.6));
  }

  function frame(now) {
    const raw = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    dtAvg = dtAvg * 0.8 + raw * 0.2;
    const dt = Math.min(0.05, dtAvg);
    adapt(raw);
    const since = (now - changedAt) / 1000;
    for (const p of parts) {
      const on = p.stage <= stage && stage < p.until && (!p.crane || placed[p.stage]);
      const wait = on && p.stage === stage && !p.crane ? p.delay : 0;
      const goal = on && since >= wait ? 1 : 0;
      if (p.t !== goal) p.t = goal > p.t ? Math.min(1, p.t + dt / IN_S) : Math.max(0, p.t - dt / OUT_S);
      const o = p.obj;
      o.visible = p.t > 0.001;
      if (!o.visible) continue;
      const e = easeInOut(p.t);
      if (p.from === "grow") { o.scale.set(1, Math.max(0.01, e), 1); o.position.y = p.base.y; }
      else if (p.from === "rise") o.position.y = p.base.y - 1.5 * (1 - e);
      else if (p.from === "place") o.position.y = p.base.y + 1.2 * (1 - e);
      else o.position.y = p.base.y + 9 * (1 - e);
    }
    // machines at work
    const t = now / 1000;
    craneTick(dt, t);
    crewTick(t);
    if (boom) boom.rotation.x = Math.sin(t * 0.8) * 0.18 - 0.05;
    // lights come on at closeout
    const lit = stage >= 6 ? 1 : 0;
    mat.glass.emissiveIntensity += (lit * 0.55 - mat.glass.emissiveIntensity) * Math.min(1, dt * 2.5);
    mat.lamp.emissiveIntensity += ((stage >= 5 ? 1.4 : 0) - mat.lamp.emissiveIntensity) * Math.min(1, dt * 2.5);
    glowLight.intensity += (lit * 140 - glowLight.intensity) * Math.min(1, dt * 2.5);

    // camera
    const [m, ty] = FRAME[Math.min(stage, 6)];
    rMul = damp(rMul, m, 0.7, dt);
    tGoal.set(0, ty, 14);
    target.x = damp(target.x, tGoal.x, 0.7, dt); target.y = damp(target.y, tGoal.y, 0.7, dt); target.z = damp(target.z, tGoal.z, 0.7, dt);
    // slow, steady orbit that eases back in after someone lets go
    spin = damp(spin, !dragging && now - userAt > 2500 ? 0.045 : 0, 1.2, dt);
    az += spin * dt;
    const base = camera.aspect < 0.8 ? 430 : camera.aspect < 1.25 ? 380 : 345;
    zoom = damp(zoom, zoomGoal, 6, dt);
    const r = base * rMul * zoom;
    camera.position.set(target.x + r * Math.sin(pol) * Math.sin(az), target.y + r * Math.cos(pol), target.z + r * Math.sin(pol) * Math.cos(az));
    camera.lookAt(target);
    renderer.render(scene, camera);

    if (visible && !document.hidden) requestAnimationFrame(frame);
    else running = false;
  }
  document.addEventListener("visibilitychange", wake);
  parts.forEach((p) => { p.obj.visible = true; });
  try { renderer.compile(scene, camera); renderer.render(scene, camera); } catch {}
  parts.forEach((p) => { p.obj.visible = false; });
  host.classList.add("ready");
  document.documentElement.dataset.crane = "on";
}

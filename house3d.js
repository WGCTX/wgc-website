/* "Watch your job go up": a real 3D house that builds itself in the 7 WGC build steps.
 * Units are feet. House 32' x 24', 9' walls, 6/12 gable roof. x = width, z = depth, y = up.
 * Listens for the "wgc:stage" event from app.js (detail = 0…6). Drag to turn the house. */
import * as THREE from "./vendor/three.module.js";

const host = document.getElementById("house3d");
if (host) start(host);

function start(host) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    host.classList.add("no-webgl");
    return;
  }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 500);

  /* ---------- light ---------- */
  scene.add(new THREE.HemisphereLight(0xeef1f4, 0x1e2024, 1.5));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.position.set(30, 50, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 140 });
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xdfe6ee, 0.8);
  rim.position.set(-40, 20, -30);
  scene.add(rim);

  /* ---------- materials ---------- */
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...o });
  const mat = {
    ground: M(0x1c1f23, { roughness: 1 }),
    soil: M(0x5a4231, { roughness: 1 }),
    concrete: M(0xb4b8bf),
    lumber: M(0xd9a066, { roughness: 0.7 }),
    truss: M(0xe2b47a, { roughness: 0.7 }),
    rebar: M(0x3b3f47, { metalness: 0.4, roughness: 0.5 }),
    stake: M(0xf47b20),
    stucco: M(0xebe5da, { roughness: 0.95 }),
    stuccoSide: M(0xd9d2c4, { roughness: 0.95 }),
    roof: M(0x2b3447, { roughness: 0.75 }),
    trim: M(0xf6f7f9, { roughness: 0.5 }),
    door: M(0x1d2a45, { roughness: 0.5 }),
    brass: M(0xf47b20, { metalness: 0.6, roughness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x7fd8f5, roughness: 0.08, metalness: 0.3, emissive: 0xffc27a, emissiveIntensity: 0 }),
    water: M(0x2f6bff, { roughness: 0.4 }),
    hot: M(0xf47b20, { roughness: 0.4 }),
    wire: M(0xf2c94c, { roughness: 0.5 }),
    duct: M(0xa9b4c4, { metalness: 0.7, roughness: 0.35 }),
    box: M(0xb4bec8),
    vent: M(0x7d8593),
    plant: M(0x3f8f5e, { roughness: 0.9 }),
    plant2: M(0x2f7a4f, { roughness: 0.9 }),
    trunk: M(0x6b4a33),
    flagBlue: M(0x2f6bff, { side: THREE.DoubleSide }),
    flagYellow: M(0xf2c94c, { side: THREE.DoubleSide }),
    flagOrange: M(0xf47b20, { side: THREE.DoubleSide }),
  };

  /* ---------- parts, each tagged with its build step ---------- */
  const parts = []; // { obj, stage, delay, from, base }
  const stageCount = [0, 0, 0, 0, 0, 0, 0];
  const add = (obj, stage, from = "drop", until = 99) => {
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const i = stageCount[stage]++;
    parts.push({ obj, stage, from, until, idx: i, base: obj.position.clone(), t: 0 });
    obj.visible = false;
    scene.add(obj);
    return obj;
  };
  const box = (w, h, d, m, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    return o;
  };
  // a beam from p to q with a square section
  const beam = (p, q, t, m, t2 = t) => {
    const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q);
    const o = new THREE.Mesh(new THREE.BoxGeometry(t, t2, a.distanceTo(b)), m);
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.lookAt(b);
    return o;
  };
  const group = (...kids) => { const g = new THREE.Group(); kids.forEach((k) => g.add(k)); return g; };

  const W = 32, D = 24, H = 9, X = W / 2, Z = D / 2, RISE = 6, OVER = 1.2;
  const RIDGE = H + RISE;

  // walls run clockwise seen from above; local +z of each wall points outward
  const WALLS = [
    { key: "front", a: [-X, Z], b: [X, Z], open: [{ u0: 3, w: 4.5, sill: 3, h: 4 }, { u0: 12, w: 3.2, sill: 0, h: 7, door: true }, { u0: 19.5, w: 6, sill: 3, h: 4 }] },
    { key: "right", a: [X, Z], b: [X, -Z], open: [{ u0: 9, w: 5, sill: 3, h: 4 }], gable: true },
    { key: "back", a: [X, -Z], b: [-X, -Z], open: [{ u0: 6, w: 4, sill: 3.5, h: 3.5 }, { u0: 21, w: 4, sill: 3.5, h: 3.5 }] },
    { key: "left", a: [-X, -Z], b: [-X, Z], open: [{ u0: 10, w: 4, sill: 3, h: 4 }], gable: true },
  ].map((w) => {
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], len = Math.hypot(dx, dz);
    return { ...w, len, d: [dx / len, dz / len], n: [dz / len, -dx / len].map((v) => -v), rot: Math.atan2(-dz, dx) };
  });
  const at = (w, u, out = 0) => [w.a[0] + w.d[0] * u + w.n[0] * out, w.a[1] + w.d[1] * u + w.n[1] * out];

  /* ----- 01 site prep & layout ----- */
  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 64), mat.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.62;
  ground.receiveShadow = true;
  scene.add(ground);
  const grid = new THREE.GridHelper(140, 70, 0xb4bec8, 0xb4bec8);
  grid.material.transparent = true;
  grid.material.opacity = 0.08;
  grid.position.y = -0.6;
  scene.add(grid);

  add(box(W + 10, 0.12, D + 10, mat.soil, 0, -0.56, 0), 0, "rise");
  const corners = [[-X - 2, Z + 2], [X + 2, Z + 2], [X + 2, -Z - 2], [-X - 2, -Z - 2]];
  corners.forEach(([x, z]) => {
    add(group(
      box(0.3, 3, 0.3, mat.stake, x, 0.9, z),
      box(0.25, 0.25, 0.25, mat.trim, x, 2.5, z),
      beam([x - Math.sign(x) * 0, 2, z], [x - Math.sign(x) * 3, 2, z], 0.15, mat.lumber, 0.5),
      beam([x, 2, z], [x, 2, z - Math.sign(z) * 3], 0.15, mat.lumber, 0.5),
    ), 0, "drop", 3);
  });
  // string lines on the building corners
  const line = new THREE.LineBasicMaterial({ color: 0xf47b20 });
  const sl = (p, q) => new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...p), new THREE.Vector3(...q)]), line);
  add(group(
    sl([-X - 3, 1.9, Z], [X + 3, 1.9, Z]), sl([-X - 3, 1.9, -Z], [X + 3, 1.9, -Z]),
    sl([X, 1.9, Z + 3], [X, 1.9, -Z - 3]), sl([-X, 1.9, Z + 3], [-X, 1.9, -Z - 3]),
  ), 0, "drop", 2);
  // 811 locate flags across the front yard
  [[-10, 21, mat.flagBlue], [-4, 22, mat.flagBlue], [3, 21.5, mat.flagYellow], [9, 22.5, mat.flagYellow], [15, 21, mat.flagOrange]].forEach(([x, z, m]) => {
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.7), m);
    flag.position.set(x + 0.5, 1.6, z);
    add(group(box(0.06, 2, 0.06, mat.trim, x, 0.4, z), flag), 0, "drop", 2);
  });

  /* ----- 02 foundation ----- */
  [[0, Z + 0.35, W + 1, 0.15], [0, -Z - 0.35, W + 1, 0.15], [X + 0.35, 0, 0.15, D + 1], [-X - 0.35, 0, 0.15, D + 1]].forEach(([x, z, w, d]) =>
    add(box(w, 0.9, d, mat.lumber, x, -0.1, z), 1, "drop", 2));
  const rebar = new THREE.Group();
  for (let x = -X + 1; x <= X - 1; x += 2) rebar.add(box(0.08, 0.08, D - 1, mat.rebar, x, -0.3, 0));
  for (let z = -Z + 1; z <= Z - 1; z += 2) rebar.add(box(W - 1, 0.08, 0.08, mat.rebar, 0, -0.26, z));
  add(rebar, 1);
  add(box(W + 0.6, 0.6, D + 0.6, mat.concrete, 0, -0.3, 0), 1, "grow");

  /* ----- 03 framing ----- */
  const S = 16 / 12, TH = 0.29, TW = 0.125; // 2x4s, 16" on centre
  const stud = (w, u, y0, y1) => {
    const [x, z] = at(w, u);
    const o = box(TW, y1 - y0, TH, mat.lumber, x, (y0 + y1) / 2, z);
    o.rotation.y = w.rot;
    return o;
  };
  const along = (w, u0, u1, y, h = 0.125) => {
    const [x, z] = at(w, (u0 + u1) / 2);
    const o = box(u1 - u0, h, TH, mat.lumber, x, y, z);
    o.rotation.y = w.rot;
    return o;
  };
  WALLS.forEach((w) => {
    const g = new THREE.Group();
    g.add(along(w, 0, w.len, 0.07), along(w, 0, w.len, H - 0.2), along(w, 0, w.len, H - 0.07));
    const inOpen = (u) => w.open.find((o) => u > o.u0 - 0.15 && u < o.u0 + o.w + 0.15);
    for (let u = 0; u <= w.len + 0.01; u += S) {
      const uu = Math.min(u, w.len - TW / 2) || TW / 2;
      const o = inOpen(uu);
      if (!o) g.add(stud(w, uu, 0.13, H - 0.26));
      else {
        const top = o.sill + o.h + 0.8;
        g.add(stud(w, uu, top, H - 0.26));
        if (o.sill > 0) g.add(stud(w, uu, 0.13, o.sill - 0.06));
      }
    }
    w.open.forEach((o) => {
      g.add(stud(w, o.u0 - 0.07, 0.13, H - 0.26), stud(w, o.u0 + o.w + 0.07, 0.13, H - 0.26));
      g.add(along(w, o.u0 - 0.1, o.u0 + o.w + 0.1, o.sill + o.h + 0.4, 0.8)); // header
      if (o.sill > 0) g.add(along(w, o.u0, o.u0 + o.w, o.sill));
    });
    add(g, 2);
  });

  /* ----- 04 roof ----- */
  const slope = Math.atan2(RISE, Z);
  const run = Z + OVER, drop = OVER * Math.tan(slope);
  for (let x = -X; x <= X + 0.01; x += 2) {
    const t = new THREE.Group();
    t.add(
      beam([x, H - drop, -Z - OVER], [x, RIDGE + 0.1, 0], 0.15, mat.truss, 0.45),
      beam([x, H - drop, Z + OVER], [x, RIDGE + 0.1, 0], 0.15, mat.truss, 0.45),
      beam([x, H + 0.15, -Z], [x, H + 0.15, Z], 0.15, mat.truss, 0.35),
      beam([x, H + 0.15, 0], [x, RIDGE, 0], 0.15, mat.truss, 0.3),
      beam([x, H + 0.15, Z * 0.55], [x, H + RISE * 0.5, Z * 0.5], 0.15, mat.truss, 0.25),
      beam([x, H + 0.15, -Z * 0.55], [x, H + RISE * 0.5, -Z * 0.5], 0.15, mat.truss, 0.25),
    );
    add(t, 3);
  }
  const panelW = run / Math.cos(slope);
  [1, -1].forEach((s) => {
    const p = box(W + 2 * OVER, 0.35, panelW, mat.roof, 0, 0, 0);
    p.position.set(0, RIDGE - run * Math.tan(slope) / 2 + 0.45, (s * run) / 2);
    p.rotation.x = s * slope;
    add(p, 3);
    const fascia = box(W + 2 * OVER, 0.6, 0.12, mat.trim, 0, H - drop + 0.1, s * (Z + OVER));
    add(fascia, 3);
  });
  add(box(W + 2 * OVER + 0.1, 0.35, 0.8, mat.roof, 0, RIDGE + 0.62, 0), 3);

  /* ----- 05 walls & MEP (rough-ins, then the back and side skin) ----- */
  const skin = (w) => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(w.len, 0); s.lineTo(w.len, H);
    if (w.gable) s.lineTo(w.len / 2, RIDGE - 0.1);
    s.lineTo(0, H); s.closePath();
    w.open.forEach((o) => {
      const h = new THREE.Path();
      h.moveTo(o.u0, o.sill + (o.door ? 0.01 : 0)); h.lineTo(o.u0 + o.w, o.sill + (o.door ? 0.01 : 0));
      h.lineTo(o.u0 + o.w, o.sill + o.h); h.lineTo(o.u0, o.sill + o.h); h.closePath();
      s.holes.push(h);
    });
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: false });
    const m = new THREE.Mesh(g, w.key === "front" || w.key === "back" ? mat.stucco : mat.stuccoSide);
    const [x, z] = at(w, 0, TH / 2);
    m.position.set(x, 0, z);
    m.rotation.y = w.rot;
    return m;
  };
  const wallByKey = Object.fromEntries(WALLS.map((w) => [w.key, w]));
  // rough-ins in the open front and right walls
  ["front", "right"].forEach((k) => {
    const w = wallByKey[k], g = new THREE.Group();
    const run2 = (u0, u1, y, m, r = 0.2) => { const [x0, z0] = at(w, u0, -0.25); const [x1, z1] = at(w, u1, -0.25); return beam([x0, y, z0], [x1, y, z1], r, m); };
    const rise2 = (u, y0, y1, m, r = 0.2) => { const [x, z] = at(w, u, -0.25); return beam([x, y0, z], [x, y1, z], r, m); };
    g.add(run2(0.5, w.len - 0.5, 4.2, mat.wire, 0.14));
    for (let u = 2; u < w.len - 1; u += 6) {
      const [x, z] = at(w, u, -0.3);
      const b = box(0.35, 0.5, 0.2, mat.box, x, 1.4, z); b.rotation.y = w.rot; g.add(b);
      g.add(rise2(u, 1.4, 4.2, mat.wire, 0.12));
    }
    if (k === "right") {
      g.add(run2(2, 8, 1.2, mat.water), run2(2, 8, 1.6, mat.hot), rise2(2, 0, 1.2, mat.water), rise2(2.3, 0, 1.6, mat.hot));
      g.add(rise2(7.5, 0, 3.6, mat.water), rise2(7.9, 0, 3.6, mat.hot));
    }
    add(g, 4);
  });
  add(group(
    box(W - 6, 1.2, 1.6, mat.duct, 0, H - 0.9, -2),
    box(3, 3, 3, mat.duct, -X + 3, 1.5, -Z + 3),
    beam([-X + 3, 3, -Z + 3], [-X + 3, H - 0.9, -2], 0.9, mat.duct),
    beam([6, 0, -4], [6, RIDGE + 1.6, -4], 0.35, mat.vent),
  ), 4);
  add(skin(wallByKey.back), 4);
  add(skin(wallByKey.left), 4);

  /* ----- 06 windows, doors & trim (and the last two walls) ----- */
  add(skin(wallByKey.front), 5);
  add(skin(wallByKey.right), 5);
  WALLS.forEach((w) => w.open.forEach((o) => {
    const g = new THREE.Group();
    const [cx, cz] = at(w, o.u0 + o.w / 2, TH / 2 + 0.2);
    const yc = o.sill + o.h / 2;
    const frame = (u0, y0, u1, y1) => { const [a0, b0] = at(w, u0, TH / 2 + 0.42); const [a1, b1] = at(w, u1, TH / 2 + 0.42); return beam([a0, y0, b0], [a1, y1, b1], 0.22, mat.trim); };
    if (o.door) {
      const d = box(o.w - 0.1, o.h - 0.05, 0.18, mat.door, cx, yc, cz); d.rotation.y = w.rot; g.add(d);
      const [kx, kz] = at(w, o.u0 + o.w - 0.5, TH / 2 + 0.35);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), mat.brass); knob.position.set(kx, 3.4, kz); g.add(knob);
    } else {
      const gl = box(o.w - 0.1, o.h - 0.1, 0.08, mat.glass, cx, yc, cz); gl.rotation.y = w.rot; g.add(gl);
      g.add(frame(o.u0 + o.w / 2, o.sill, o.u0 + o.w / 2, o.sill + o.h)); // mullion
      g.add(frame(o.u0 - 0.2, o.sill - 0.1, o.u0 + o.w + 0.2, o.sill - 0.1)); // sill
    }
    g.add(frame(o.u0 - 0.1, o.sill + o.h + 0.1, o.u0 + o.w + 0.1, o.sill + o.h + 0.1));
    g.add(frame(o.u0 - 0.1, o.sill, o.u0 - 0.1, o.sill + o.h + 0.1), frame(o.u0 + o.w + 0.1, o.sill, o.u0 + o.w + 0.1, o.sill + o.h + 0.1));
    add(g, 5);
  }));

  /* ----- 07 final walkthrough: flatwork, landscaping, lights on ----- */
  add(box(9, 0.14, 16, mat.concrete, 9, -0.5, Z + 8.5), 6, "rise");
  add(box(3.2, 0.12, 7, mat.concrete, -2.4, -0.5, Z + 3.5), 6, "rise");
  add(box(8.2, 0.12, 3, mat.concrete, 1.9, -0.49, Z + 5.5), 6, "rise");
  [[-10, Z + 1.6], [-7, Z + 1.8], [-13.5, Z + 1.7], [13.5, Z + 1.6], [X + 1.8, 4], [X + 1.7, -6]].forEach(([x, z], i) => {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + (i % 3) * 0.25, 1), i % 2 ? mat.plant : mat.plant2);
    s.position.set(x, 0, z); s.scale.y = 0.8;
    add(s, 6);
  });
  const tree = (x, z, s) => {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(3.2 * s, 1), mat.plant2);
    c.position.set(x, 6.5 * s, z);
    return group(box(0.6 * s, 5 * s, 0.6 * s, mat.trunk, x, 2 * s, z), c);
  };
  add(tree(-22, 14, 1), 6);
  add(tree(24, -10, 0.85), 6);
  const porch = new THREE.PointLight(0xffc27a, 0, 18, 1.6);
  porch.position.set(-2.4, 7.6, Z + 1.2);
  scene.add(porch);

  /* ---------- animation ---------- */
  let stage = +(document.documentElement.dataset.stage || 0);
  let changedAt = performance.now();
  let swing = 0;
  document.addEventListener("wgc:stage", (e) => { stage = e.detail; changedAt = performance.now(); swing = 1.6; wake(); });
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const back = (t) => { const c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

  // camera: slow orbit, drag to turn
  const HOME = 0.62;
  let az = HOME, pol = 1.12, userAt = -1e9, dragging = false, lastX = 0, lastY = 0;
  const target = new THREE.Vector3(0, 4.5, 3);
  const el = renderer.domElement;
  el.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; el.setPointerCapture(e.pointerId); host.classList.add("grab"); });
  el.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    az -= (e.clientX - lastX) * 0.008;
    pol = Math.min(1.38, Math.max(0.55, pol - (e.clientY - lastY) * 0.005));
    lastX = e.clientX; lastY = e.clientY; userAt = performance.now(); wake();
  });
  const up = () => { dragging = false; host.classList.remove("grab"); };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(() => { resize(); wake(); }).observe(host);
  resize();

  let running = false, visible = false, last = performance.now();
  const wake = () => { if (visible && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; wake(); }).observe(host);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const since = (now - changedAt) / 1000;
    let busy = false;
    for (const p of parts) {
      const on = p.stage <= stage && stage < p.until;
      const wait = on && p.stage === stage ? Math.min(p.idx * 0.06, 1.2) : 0;
      const goal = on && since >= wait ? 1 : 0;
      if (p.t !== goal) {
        busy = true;
        p.t = goal > p.t ? Math.min(1, p.t + dt / 0.55) : Math.max(0, p.t - dt / 0.3);
      }
      const o = p.obj;
      o.visible = p.t > 0.001;
      if (!o.visible) continue;
      const e = goal ? back(p.t) : easeOut(p.t);
      if (p.from === "grow") { o.scale.set(1, Math.max(0.01, easeOut(p.t)), 1); o.position.y = p.base.y - 0.3 * (1 - easeOut(p.t)); }
      else if (p.from === "rise") o.position.y = p.base.y - 1.5 * (1 - e);
      else o.position.y = p.base.y + 10 * (1 - e);
    }
    // lights come on at the walkthrough
    const glow = stage >= 6 ? 0.9 : 0;
    mat.glass.emissiveIntensity += (glow - mat.glass.emissiveIntensity) * Math.min(1, dt * 3);
    porch.intensity += ((stage >= 6 ? 60 : 0) - porch.intensity) * Math.min(1, dt * 3);
    if (Math.abs(glow - mat.glass.emissiveIntensity) > 0.01) busy = true;

    if (!dragging && now - userAt > 3500) {
      if (swing > 0) {
        swing -= dt;
        const goal = HOME + Math.round((az - HOME) / (2 * Math.PI)) * 2 * Math.PI;
        az += (goal - az) * Math.min(1, dt * 2.5);
      } else az += dt * 0.07;
    }
    const r = camera.aspect < 0.9 ? 100 : camera.aspect < 1.3 ? 84 : 74;
    camera.position.set(target.x + r * Math.sin(pol) * Math.sin(az), target.y + r * Math.cos(pol), target.z + r * Math.sin(pol) * Math.cos(az));
    camera.lookAt(target);
    renderer.render(scene, camera);

    if (visible && !document.hidden) requestAnimationFrame(frame);
    else running = false;
    void busy;
  }
  document.addEventListener("visibilitychange", wake);
  host.classList.add("ready");
}

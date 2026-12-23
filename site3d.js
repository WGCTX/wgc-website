/* "Watch it go up": a construction simulator for a two-story steel-frame commercial building, 84' x 54'.
 * Each of the 7 WGC steps is a schedule: every piece (stake, footing, column, beam, joist, deck sheet, wall
 * panel, glass bay...) has its own start time and goes in one at a time, in real construction order. The crane
 * sets the last piece of each crane step and then fetches the next material; the crew works each step.
 * Units are feet; x = width, z = depth (front faces +z, toward the parking lot), y = up.
 * Listens for "wgc:stage" (0…6); sends "wgc:stage-done" when a step's schedule has finished. */
import * as THREE from "./vendor/three.module.js";
import { HDRLoader } from "./vendor/addons/loaders/HDRLoader.js";
import { EffectComposer } from "./vendor/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "./vendor/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "./vendor/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "./vendor/addons/postprocessing/ShaderPass.js";
import { RoundedBoxGeometry } from "./vendor/addons/geometries/RoundedBoxGeometry.js";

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
  // iPhone/iPad (iPadOS reports itself as a Mac with touch): Safari gives a web page little graphics memory
  const iOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // graphics quality. High: ambient occlusion, full-size textures, bigger shadow map. Phones and tablets start on Low.
  let qPref = null;
  try { qPref = localStorage.getItem("wgc3dq"); } catch {}
  let HQ = qPref ? qPref === "high" : !small && !iOS && !/Android|Mobi/i.test(navigator.userAgent);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.localClippingEnabled = true;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xb9c2ca, 620, 2200);
  const camera = new THREE.PerspectiveCamera(30, 1, 8, 4000);

  /* ---------- light: sky reflections, sun, fill ---------- */
  // mood: 0 = day, 1 = night. Every light is set from here, so the whole scene can change light at once
  const day = { env: 0.75, bg: 0.85, fog: new THREE.Color(0xb9c2ca) }, night = { fog: new THREE.Color(0x0d1016), sun: new THREE.Color(0x8fb0e6) }, sunDay = new THREE.Color(0xfff0da);
  let mood = 0;
  const setMood = (m) => {
    mood = m;
    const mix = (a, b) => a + (b - a) * m;
    scene.environmentIntensity = mix(day.env, 0.13); scene.backgroundIntensity = mix(day.bg, 0.02);
    scene.fog.color.lerpColors(day.fog, night.fog, m);
    sun.intensity = mix(3.1, 0.55); sun.color.lerpColors(sunDay, night.sun, m);
    hemi.intensity = mix(0.55, 0.2); rim.intensity = mix(0.5, 1.1);
  };
  { // a small sky made on the fly gives steel and glass something real to reflect
    const env = new THREE.Scene();
    const sky = new THREE.SphereGeometry(50, 48, 24);
    const pos = sky.attributes.position, col = [];
    const zen = new THREE.Color(0x5d7fa6), hor = new THREE.Color(0xe6d6bf), gnd = new THREE.Color(0x2b2724), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 50;
      if (y >= 0) c.copy(hor).lerp(zen, Math.pow(y, 0.55)); else c.copy(hor).lerp(gnd, Math.min(1, -y * 3));
      col.push(c.r, c.g, c.b);
    }
    sky.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    env.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(40, 36, 30) }));
    sunDisc.position.set(130, 190, 110).normalize().multiplyScalar(40);
    env.add(sunDisc);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.035).texture;
    scene.environmentIntensity = 0.75;
    pm.dispose();
    new HDRLoader().load(small || iOS ? "assets/pbr/sky_512.hdr" : "assets/pbr/sky_1k.hdr", (t) => { // photographed clear sky (CC0, Poly Haven)
      t.mapping = THREE.EquirectangularReflectionMapping;
      const g = new THREE.PMREMGenerator(renderer);
      const old = scene.environment;
      scene.environment = g.fromEquirectangular(t).texture;
      day.env = 0.6;
      // put the sun where it is in the photo (so shadows agree with the reflections) and haze the horizon in its color
      const { data, width: w, height: h } = t.image, half = data instanceof Uint16Array, val = (i) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
      let best = 0, bi = 0;
      for (let j = 0; j < h / 2; j++) for (let i = 0; i < w; i += 2) { const k = (j * w + i) * 4, l = val(k) + val(k + 1) + val(k + 2); if (l > best) { best = l; bi = j * w + i; } }
      const az = ((bi % w) + 0.5) / w * Math.PI * 2 - Math.PI, el = Math.max(0.5, (0.5 - (Math.floor(bi / w) + 0.5) / h) * Math.PI);
      sun.position.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(320); sun.position.add(sun.target.position);
      const hz = Math.floor(h * 0.47), c = new THREE.Color(); let n = 0, cr = 0, cg = 0, cb = 0;
      for (let i = 0; i < w; i += 8) { const k = (hz * w + i) * 4; cr += val(k); cg += val(k + 1); cb += val(k + 2); n++; }
      c.setRGB(cr / n, cg / n, cb / n, THREE.LinearSRGBColorSpace); const m = Math.max(c.r, c.g, c.b); c.multiplyScalar(0.78 / m);
      day.fog.copy(c);
      t.mapping = THREE.EquirectangularReflectionMapping;
      scene.background = t; day.bg = 0.85; setMood(mood);
      old?.dispose(); g.dispose();
      wake();
    });
  }
  const hemi = new THREE.HemisphereLight(0xeef2f6, 0x1d2024, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0da, 3.1);
  sun.position.set(130, 190, 110);
  sun.castShadow = true;
  const SM = small ? 1024 : 2048;
  sun.shadow.mapSize.set(SM, SM);
  Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 60, far: 480 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.45;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xdfe6ee, 0.5);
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
  const noise = (g, w, h, base, spread, n, a = 0.35) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) { const v = Math.random() * spread - spread / 2; g.fillStyle = v > 0 ? `rgba(255,255,255,${a * v / spread})` : `rgba(0,0,0,${-a * v / spread * 1.4})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }
  };
  const groundTex = tex(256, 256, (g, w, h) => noise(g, w, h, "#202326", 60, 5000, 0.5), 90, 90);
  const soilTex = tex(256, 256, (g, w, h) => noise(g, w, h, "#4a4038", 70, 6000, 0.6), 8, 6);
  const concTex = tex(256, 256, (g, w, h) => noise(g, w, h, "#bfc2c5", 50, 4000, 0.35), 6, 4);
  const asphTex = tex(256, 256, (g, w, h) => noise(g, w, h, "#2a2d31", 80, 7000, 0.6), 12, 6);
  const deckTex = () => tex(32, 32, (g) => {
    g.fillStyle = "#9aa1a9"; g.fillRect(0, 0, 32, 32);
    g.fillStyle = "#6e757d"; g.fillRect(0, 0, 32, 10);
    g.fillStyle = "#b5bbc2"; g.fillRect(0, 10, 32, 3);
  }, 1, 54);
  const panelTex = tex(96, 8, (g) => {
    const gr = g.createLinearGradient(0, 0, 96, 0);
    gr.addColorStop(0, "#c3c8cd"); gr.addColorStop(0.5, "#d6dade"); gr.addColorStop(1, "#c6cbd0");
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
  });
  const fenceTex = tex(32, 32, (g) => {
    g.clearRect(0, 0, 32, 32);
    g.strokeStyle = "rgba(200,205,210,.9)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 16); g.lineTo(16, 0); g.lineTo(32, 16); g.lineTo(16, 32); g.closePath(); g.stroke();
  });
  const aoTex = tex(128, 128, (g) => { // soft contact shadow around the building's base
    const gr = g.createRadialGradient(64, 64, 18, 64, 64, 64);
    gr.addColorStop(0, "rgba(0,0,0,.85)"); gr.addColorStop(0.55, "rgba(0,0,0,.45)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  aoTex.wrapS = aoTex.wrapT = THREE.ClampToEdgeWrapping;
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
    ground: M(0xffffff, { map: groundTex, roughness: 1 }),
    soil: M(0xffffff, { map: soilTex, roughness: 1 }),
    soilDark: M(0x2e2823, { roughness: 1 }),
    concrete: M(0xffffff, { map: concTex, roughness: 0.92 }),
    concreteLight: M(0xf2f2f2, { map: concTex, roughness: 0.9 }),
    lumber: M(0xd9a066, { roughness: 0.7 }),
    rebar: M(0x6a5444, { metalness: 0.5, roughness: 0.55 }),
    steel: M(0x6d7680, { metalness: 0.75, roughness: 0.38 }),
    steelDark: M(0x3e444b, { metalness: 0.7, roughness: 0.45 }),
    joist: M(0x8a939c, { metalness: 0.7, roughness: 0.42 }),
    deck: M(0xffffff, { map: deckTex(), metalness: 0.55, roughness: 0.42 }),
    roofDeck: M(0xffffff, { map: deckTex(), metalness: 0.55, roughness: 0.42 }),
    membrane: M(0xdfe1e4, { roughness: 0.7 }),
    block: M(0xffffff, { map: blockTex, roughness: 0.95 }),
    panel: M(0xffffff, { map: panelTex, metalness: 0.4, roughness: 0.4, side: THREE.DoubleSide }),
    stone: M(0xffffff, { map: stoneTex, roughness: 0.95 }),
    band: M(0x2b2f34, { metalness: 0.55, roughness: 0.35 }),
    mullion: M(0x2f3439, { metalness: 0.7, roughness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x5d7c93, metalness: 0.9, roughness: 0.05, transparent: true, opacity: 0.55, emissive: 0xffd6a0, emissiveIntensity: 0 }),
    rtu: M(0xc9cdd1, { metalness: 0.55, roughness: 0.4 }),
    fan: M(0x2a2e33, { metalness: 0.5, roughness: 0.5 }),
    duct: M(0xb7c0c9, { metalness: 0.85, roughness: 0.28 }),
    pipe: M(0xb03a2e, { metalness: 0.3, roughness: 0.45 }),   // sprinkler pipe is red
    water: M(0x2f6bff, { roughness: 0.4 }),
    sewer: M(0x3f8f5e, { roughness: 0.5 }),
    conduit: M(0xd9b44a, { metalness: 0.5, roughness: 0.4 }),
    gear: M(0x9aa2aa, { metalness: 0.5, roughness: 0.45 }),
    orange: M(0xf47b20, { metalness: 0.3, roughness: 0.45 }),
    yellow: M(0xe9b53a, { metalness: 0.25, roughness: 0.5 }),
    rubber: M(0x1d1f22, { roughness: 0.9 }),
    cabGlass: M(0x26323c, { metalness: 0.8, roughness: 0.1 }),
    white: M(0xeceef0, { roughness: 0.55 }),
    roll: M(0xffffff, { map: rollTex, metalness: 0.5, roughness: 0.4 }),
    asphalt: M(0xffffff, { map: asphTex, roughness: 0.95 }),
    stripe: M(0xffffff, { roughness: 0.55 }),
    plant: M(0x3f7f55, { roughness: 0.9 }),
    plant2: M(0x2f6a47, { roughness: 0.9 }),
    trunk: M(0x5f4330),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff3dd, emissive: 0xffe2b0, emissiveIntensity: 0 }),
    sign: new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 }),
    fence: new THREE.MeshStandardMaterial({ map: fenceTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5 }),
    ao: new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, opacity: 0.55 }),
  };
  const CAR = [0x9aa1a9, 0x23272c, 0xe6e8ea, 0x3d4b5c, 0x7a6a52, 0x5b6168, 0xd9dcdf].map((c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }));
  // thin or see-through things don't cast shadows (saves a lot of shadow work)
  const NO_SHADOW = new Set([mat.rebar, mat.stripe, mat.mullion, mat.glass, mat.lamp, mat.conduit, mat.pipe, mat.fence]);

  /* ---------- photo-scanned surfaces (CC0, Poly Haven), mapped in world space at real-world size ----------
     Color, surface relief (normal map) and roughness/occlusion come from scanned textures. They're projected from the
     world position, so a 3-ft footing and an 84-ft slab show the same grain size instead of a stretched picture. */
  const texLoader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const px1 = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
  const FLAT = { diff: px1(255, 255, 255), nor: px1(128, 128, 255), arm: px1(255, 255, 0) };
  FLAT.diff.colorSpace = THREE.SRGBColorSpace;
  const SETS = {};
  const pbrSet = (name) => SETS[name] || (SETS[name] = { diff: { value: FLAT.diff }, nor: { value: FLAT.nor }, arm: { value: FLAT.arm }, hq: null });
  const loadSets = (hq) => {
    for (const name in SETS) {
      if (SETS[name].hq === hq) continue;
      SETS[name].hq = hq;
      for (const k of ["diff", "nor", "arm"]) {
        const url = `assets/pbr/${name}_${k === "nor" ? "nor_gl" : k}${hq ? "" : "_s"}.webp`;
        const got = (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
        t.colorSpace = k === "diff" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        const old = SETS[name][k].value; SETS[name][k].value = t;
        if (!Object.values(FLAT).includes(old)) old.dispose();
        wake();
        };
        texLoader.load(url, got, undefined, () => setTimeout(() => texLoader.load(url, got), 1500)); // a dropped connection: ask once more
      }
    }
  };
  // amt: x = how much of the scanned color, y = relief strength, z = occlusion, w = roughness detail
  const pbr = (m, name, ftPerTile, { diff = 1, nor = 1, ao = 0.6, rough = 1, tint = 1, macro = 0 } = {}) => {
    const S = pbrSet(name);
    m.map = null;
    if (tint !== 1) m.color.multiplyScalar(tint);
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { tpDiff: S.diff, tpNor: S.nor, tpArm: S.arm, tpScale: { value: 1 / ftPerTile }, tpK: { value: new THREE.Vector4(diff, nor, ao, rough) } });
      sh.vertexShader = "varying vec3 vTpP;\nvarying vec3 vTpN;\n" + sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
        vec4 tpW = vec4(transformed, 1.0); vec3 tpNo = objectNormal;
        #ifdef USE_INSTANCING
          tpW = instanceMatrix * tpW; tpNo = mat3(instanceMatrix) * tpNo;
        #endif
        vTpP = (modelMatrix * tpW).xyz; vTpN = normalize(mat3(modelMatrix) * tpNo);`);
      sh.fragmentShader = `uniform sampler2D tpDiff, tpNor, tpArm; uniform float tpScale; uniform vec4 tpK;
        varying vec3 vTpP; varying vec3 vTpN; vec4 tpArmS; vec2 tpUV;
        mat3 tpFrame(vec3 eye, vec3 n, vec2 uv) {
          vec3 q0 = dFdx(eye), q1 = dFdy(eye); vec2 st0 = dFdx(uv), st1 = dFdy(uv);
          vec3 q1p = cross(q1, n), q0p = cross(n, q0);
          vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
          float det = max(dot(T, T), dot(B, B)); float s = det == 0.0 ? 0.0 : inversesqrt(det);
          return mat3(T * s, B * s, n);
        }\n` + sh.fragmentShader
        .replace("#include <map_fragment>", `#include <map_fragment>
          { vec3 a = abs(vTpN); tpUV = (a.y > max(a.x, a.z) ? vTpP.xz : (a.x > a.z ? vTpP.zy : vTpP.xy)) * tpScale; }
          tpArmS = texture2D(tpArm, tpUV);
          vec2 tpUV2 = mat2(0.80, -0.60, 0.60, 0.80) * tpUV * 0.31 + 0.37;
          vec3 tpC = mix(texture2D(tpDiff, tpUV).rgb, texture2D(tpDiff, tpUV2).rgb, 0.45);
          diffuseColor.rgb *= mix(vec3(1.0), tpC, tpK.x) * mix(1.0, tpArmS.r, tpK.z);${macro ? `
          { vec2 q = vTpP.xz * 0.045; float n = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { vec2 f = fract(q), c = floor(q); f = f * f * (3.0 - 2.0 * f);
              #define TPH(p) fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5)
              n += a * mix(mix(TPH(c), TPH(c + vec2(1, 0)), f.x), mix(TPH(c + vec2(0, 1)), TPH(c + vec2(1, 1)), f.x), f.y); q = q * 2.17 + 11.3; a *= 0.5; }
            float m = (n - 0.47) * 2.0 * ${macro.toFixed(2)}; diffuseColor.rgb *= vec3(1.0 + m, 1.0 + m * 0.92, 1.0 + m * 0.8); }` : ""}`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor * mix(1.0, tpArmS.g * 1.2, tpK.w), 0.04, 1.0);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          { vec3 mn = texture2D(tpNor, tpUV).xyz * 2.0 - 1.0; mn.xy *= tpK.y; normal = normalize(tpFrame(-vViewPosition, normal, tpUV) * mn); }`);
    };
    m.customProgramCacheKey = () => "tp" + macro;
    m.needsUpdate = true;
    return m;
  };
  mat.ground.color.set(0xb9a58c); pbr(mat.ground, "dry_ground_rocks", 24, { tint: 0.52, diff: 0.85, nor: 0.7, ao: 0, macro: 0.26 });
  mat.soil.color.set(0xb79c82); pbr(mat.soil, "dry_ground_rocks", 9, { tint: 0.72, nor: 1.5, macro: 0.6 });
  pbr(mat.concrete, "concrete_floor_02", 6.5, { tint: 1.5, nor: 0.7 });
  pbr(mat.concreteLight, "concrete_floor_02", 6.5, { tint: 1.75, nor: 0.6 });
  mat.asphalt.color.set(0x3a3c40); mat.asphalt.roughness = 0.86;
  pbr(mat.asphalt, "asphalt_02", 6, { diff: 0.42, nor: 0.6, ao: 0, rough: 0.3, macro: 0.12 }); // new paving: dark and even, with only a fine grain
  pbr(mat.stone, "stone_brick_wall_001", 5.5, { tint: 1.35, nor: 1.1, ao: 0.8 });
  mat.panel.color.set(0xcfd3d7); mat.panel.metalness = 0.55; mat.panel.roughness = 0.42;
  pbr(mat.panel, "corrugated_iron_02", 5, { diff: 0, nor: 1.1, ao: 0.4, rough: 0.6 });
  pbr(mat.membrane, "white_rough_plaster", 7, { diff: 0.6, tint: 1.08, nor: 0.5 });
  // the WGC headquarters: limestone and marble, a rusticated stone base, black steel and weathering steel
  const lime = pbr(M(0xeee4d1, { roughness: 0.85 }), "white_rough_plaster", 9, { diff: 0.35, nor: 0.45, ao: 0.5 });
  const marble = pbr(M(0xf4ede1, { roughness: 0.5 }), "white_rough_plaster", 6, { diff: 0.18, nor: 0.22, ao: 0.3, rough: 0.5 });
  const rustic = pbr(M(0xf3e6cf, { roughness: 0.9 }), "stone_brick_wall_001", 6, { tint: 2.1, nor: 1.25, ao: 0.7 });
  const blackSteel = M(0x17191b, { metalness: 0.85, roughness: 0.3 });
  // the company logo (assets/logo.png) drawn onto a texture: on a disc, or with the name beside it (truck trailers)
  const logoImg = new Image(); logoImg.src = "assets/logo.png";
  const logoTexs = [];
  const logoTex = (size, bg, wide = false) => {
    const c = document.createElement("canvas"); c.width = wide ? size * 4 : size; c.height = size;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const draw = () => {
      const g = c.getContext("2d");
      if (wide) { g.fillStyle = bg; g.fillRect(0, 0, c.width, size); }
      else { g.clearRect(0, 0, size, size); g.fillStyle = bg; g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, 7); g.fill(); }
      if (logoImg.complete && logoImg.naturalWidth) {
        const k = (wide ? 0.78 : 0.7) * size / Math.max(logoImg.naturalWidth, logoImg.naturalHeight), w = logoImg.naturalWidth * k, h = logoImg.naturalHeight * k;
        g.drawImage(logoImg, wide ? size * 0.25 : (size - w) / 2, (size - h) / 2, w, h);
      }
      if (wide) {
        g.fillStyle = "#1b1d20"; g.font = `800 ${size * 0.36}px 'Barlow Condensed', 'Arial Narrow', sans-serif`; g.textBaseline = "middle";
        g.fillText("WESTERN", size * 1.25, size * 0.38);
        g.fillStyle = "#f47b20"; g.font = `700 ${size * 0.2}px 'Barlow Condensed', 'Arial Narrow', sans-serif`;
        g.fillText("GENERAL CONTRACTING", size * 1.27, size * 0.7);
      }
      t.needsUpdate = true;
    };
    draw(); logoTexs.push(draw);
    return t;
  };
  logoImg.onload = () => logoTexs.forEach((d) => d());
  document.fonts?.ready.then(() => logoTexs.forEach((d) => d()));
  const corten = pbr(M(0x7d3f20, { metalness: 0.4, roughness: 0.72 }), "corrugated_iron_02", 6, { diff: 0.3, nor: 0.25, ao: 0.6 });
  const bronze = M(0x5a4530, { metalness: 0.9, roughness: 0.32 });
  mat.mullion.color.set(0x15171a);

  /* ---------- the schedule engine ---------- */
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const UNIT = new THREE.BoxGeometry(1, 1, 1);
  const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  const dummy = new THREE.Object3D();
  const MODES = { drop: 0, rise: 1, grow: 2, growx: 3, growz: 4, pop: 5, slide: 6, reveal: 7 };
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), _m = new THREE.Matrix4();
  const AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

  class Batch {
    constructor(m, geo, owner) { this.m = m; this.geo = geo; this.owner = owner; this.list = []; this.t = []; this.mode = []; this.d = []; }
    _push() { dummy.updateMatrix(); this.list.push(dummy.matrix.clone()); this.t.push(this.owner.slot()); this.mode.push(MODES[this.owner.mode]); this.d.push(this.owner.dur); return this; }
    box(w, h, d, x, y, z, ry = 0) { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(w, h, d); return this._push(); }
    beam(p, q, t, t2 = t) {
      const a = V(p), b = V(q);
      dummy.position.copy(a).add(b).multiplyScalar(0.5); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.lookAt(b); dummy.scale.set(t, t2, a.distanceTo(b)); return this._push();
    }
    rod(p, q, r) { // cylinder from p to q (its local +y runs from p toward q, so "grow" extends it from p)
      const a = V(p), b = V(q);
      dummy.position.copy(a).add(b).multiplyScalar(0.5); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.lookAt(b); dummy.rotateX(Math.PI / 2); dummy.scale.set(r * 2, a.distanceTo(b), r * 2); return this._push();
    }
    build() {
      const n = this.list.length;
      const im = new THREE.InstancedMesh(this.geo, this.m, n);
      this.pos = new Float32Array(n * 3); this.quat = new Float32Array(n * 4); this.scl = new Float32Array(n * 3);
      this.list.forEach((mm, i) => { im.setMatrixAt(i, mm); mm.decompose(_p, _q, _s); _p.toArray(this.pos, i * 3); _q.toArray(this.quat, i * 4); _s.toArray(this.scl, i * 3); });
      im.computeBoundingSphere(); // bounds of the finished pieces, kept while they're hidden
      for (let i = 0; i < n; i++) im.setMatrixAt(i, ZERO);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = !NO_SHADOW.has(this.m); im.receiveShadow = true;
      this.prog = new Float32Array(n);
      this.im = im; this.list = null;
      return im;
    }
  }

  const parts = [];
  let place = ""; // where the visitor is: "" (the site), "dig", "shop" (its shell is off) or "room" (trade by trade)
  let growNow = 1; // how much of the shop floor or the room is built, 0-1
  const cursor = [0, 0, 0, 0, 0, 0, 0], lastStart = [0, 0, 0, 0, 0, 0, 0];
  const stageEnd = [0, 0, 0, 0, 0, 0, 0], craneEnd = [0, 0, 0, 0, 0, 0, 0];
  /* A part is one activity in a step. Options:
     from   how its pieces arrive (drop = set from above, rise, grow = extend up, growx/growz = sweep along x/z,
            pop, slide = drive in from `off`, reveal = wall panels installed from one end)
     gap    seconds between pieces (0 = all at once); p.unit(fn) makes several instances one piece
     dur    seconds each piece takes to arrive
     at     start time in the step (default: after the previous activity), par = start with the previous one
     until  the step it leaves at; crane = waits for the crane to set it; label = the live "now" line */
  const part = (stage, o = {}) => {
    const { from = "drop", until = 99, crane = false, gap = 0, dur = 0.9, at, par = false, label = "", off = null, lag = 0, cut = false, place: where = "", win = null } = o;
    const g = new THREE.Group();
    const batches = new Map(), objs = [];
    const P = {
      g, mode: from, dur, clock: 0, inUnit: false,
      slot() { const t = P.clock; if (!P.inUnit) P.clock += gap; return t; },
      unit(fn) { const t0 = P.clock; P.inUnit = true; fn(); P.inUnit = false; P.clock = t0 + gap; },
      pause(s) { P.clock += s; },
      as(mode, fn) { const m = P.mode; P.mode = mode; fn(); P.mode = m; },
      b(m, geo = UNIT) { const k = m.uuid + geo.uuid; if (!batches.has(k)) batches.set(k, new Batch(m, geo, P)); return batches.get(k); },
      c(m) { return P.b(m, CYL); },
      add(o, opt = {}) {
        if (!opt.keepShadow) o.traverse((x) => { if (x.isMesh) { x.castShadow = !NO_SHADOW.has(x.material); x.receiveShadow = true; } });
        g.add(o);
        let minY = 0;
        if (o.geometry) { o.geometry.computeBoundingBox(); minY = o.geometry.boundingBox.min.y; }
        const rec = { o, t: P.slot(), mode: MODES[opt.mode || P.mode], d: opt.dur || P.dur, base: o.position.clone(), bs: o.scale.clone(), minY, prog: 0 };
        if (rec.mode === MODES.reveal) { // clone the material so this wall can be revealed on its own
          rec.plane = new THREE.Plane(new THREE.Vector3(), 0);
          const src = o.material; o.material = src.clone(); o.material.clippingPlanes = [rec.plane];
          o.material.onBeforeCompile = src.onBeforeCompile; o.material.customProgramCacheKey = src.customProgramCacheKey;
        }
        objs.push(rec);
        o.visible = false;
        return o;
      },
      done() {
        let last = 0;
        for (const bt of batches.values()) if (bt.list.length) { last = Math.max(last, ...bt.t); g.add(bt.build()); }
        for (const r of objs) last = Math.max(last, r.t);
        const span = last + P.dur;
        let st;
        if (crane) st = 0;
        else if (typeof at === "number") st = at;
        else if (par) st = lastStart[stage];
        else st = cursor[stage];
        st += lag;
        if (where) { /* shown by the page, not part of the schedule */ } else if (!crane) {
          if (!par && typeof at !== "number") { cursor[stage] = st + last + P.dur * 0.55; lastStart[stage] = st; }
          stageEnd[stage] = Math.max(stageEnd[stage], st + span);
        } else craneEnd[stage] = Math.max(craneEnd[stage], span);
        parts.push({ g, stage, until, crane, cut, place: where, win, start: st, span, batches: [...batches.values()].filter((b) => b.im), objs, label, off: off ? V(off) : null, doneKey: "" });
        g.visible = false;
        scene.add(g);
        return g;
      },
    };
    return P;
  };
  const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; };

  // a flat wall with openings; runs from a to b (x,z), extruded outward. userData.run lets it be revealed end to end.
  // an opening's outline: rectangle, or a Roman arch (semicircle on top) when `arch` is set
  const opening = (P, u0, v0, u1, v1, arch) => {
    const p = new P(); p.moveTo(u0, v0); p.lineTo(u1, v0);
    if (arch) { const rw = (u1 - u0) / 2; p.lineTo(u1, v1 - rw); p.absarc((u0 + u1) / 2, v1 - rw, rw, 0, Math.PI, false); }
    else { p.lineTo(u1, v1); p.lineTo(u0, v1); }
    p.closePath(); return p;
  };
  const wall = (a, b, h, holes, m, depth = 0.4, out = 0.55, y0 = 0) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), rot = Math.atan2(-dz, dx);
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(len, 0); s.lineTo(len, h); s.lineTo(0, h); s.closePath();
    holes.forEach((hd) => s.holes.push(opening(THREE.Path, ...hd)));
    const o = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 16 }), m);
    const nx = Math.sin(rot), nz = Math.cos(rot);
    o.position.set(a[0] + nx * out, y0, a[1] + nz * out);
    o.rotation.y = rot;
    o.userData.run = { ax: a[0], az: a[1], dx: dx / len, dz: dz / len, len };
    return o;
  };

  /* ---------- the building's numbers ---------- */
  const W = 84, D = 54, X = W / 2, Z = D / 2;
  const L2 = 15, ROOF = 28, PAR = 31.5;
  const XS = [-42, -21, 0, 21, 42], ZS = [-27, -9, 9, 27];

  /* ================= ground ================= */
  const ground = mesh(new THREE.CircleGeometry(2400, 96), mat.ground, 0, -0.62, 0);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  /* ================= 01 site work & utilities ================= */
  { const p = part(0, { from: "rise", dur: 1.2, label: "Clearing and grading the site" }); p.b(mat.soil).box(150, 0.2, 162, 0, -0.52, 31); p.done(); }
  { // tyre and track marks pressed into the graded dirt, gone once the lot is paved
    const N = small || iOS ? 512 : 1024, SX = 150, SZ = 162, H = new Float32Array(N * N), A = new Float32Array(N * N);
    const rut = (pts, gauge, wd, lug) => { // two ruts with a tread pattern along a smooth path (feet, from the pad's corner)
      const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x + SX / 2, 0, z - 31 + SZ / 2))), L = c.getLength(), n = Math.ceil(L * 5), p = new THREE.Vector3(), t = new THREE.Vector3();
      for (let i = 0; i <= n; i++) { c.getPointAt(i / n, p); c.getTangentAt(i / n, t); const s = i / n * L;
        for (const sg of [-1, 1]) for (let k = -10; k <= 10; k++) { const e = k / 10, o = sg * gauge / 2 + e * wd / 2, x = Math.floor((p.x - t.z * o) / SX * N), y = Math.floor((p.z + t.x * o) / SZ * N); if (x < 1 || y < 1 || x > N - 2 || y > N - 2) continue;
          const j = y * N + x, edge = Math.min(1, (1 - Math.abs(e)) * 3.5), bar = ((s / lug + Math.abs(e) * 0.5) % 1) < 0.5 ? 1 : 0.45; H[j] = Math.min(H[j], -edge * bar); A[j] = Math.max(A[j], edge * (0.35 + 0.45 * bar)); } }
    };
    for (const q of [[[-16, 111], [-12, 92], [8, 78], [40, 72], [74, 76]], [[-14, 111], [-8, 86], [14, 68], [44, 64], [74, 66]], [[74, 98], [40, 92], [10, 98], [-12, 110]], [[-13, 111], [-18, 86], [-19, 56], [-18, 34]],
      [[-56, 42], [-54, 10], [-58, -48]], [[-70, -40], [-20, -42], [30, -38], [72, -44]], [[-51, 111], [-47, 107], [-51, 100], [-62, 96], [-74, 97]]]) rut(q, 6.6, 1.5, 0.9);
    rut([[-74, 74], [-60, 74], [-46, 74]], 6.8, 2.1, 0.62);
    const px = new Uint8Array(N * N * 4), nm = new Uint8Array(N * N * 4), k = 2.2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const j = y * N + x, i = j * 4, dx = (H[y * N + Math.min(N - 1, x + 1)] - H[y * N + Math.max(0, x - 1)]) * k, dy = (H[Math.min(N - 1, y + 1) * N + x] - H[Math.max(0, y - 1) * N + x]) * k, l = Math.hypot(dx, dy, 1);
      px[i] = 74; px[i + 1] = 49; px[i + 2] = 34; px[i + 3] = Math.min(255, A[j] * 175 + Math.min(70, Math.hypot(dx, dy) * 45)); nm[i] = 127 - dx / l * 127; nm[i + 1] = 127 + dy / l * 127; nm[i + 2] = 127 + 127 / l; nm[i + 3] = 255; }
    const T = (d, srgb) => { const t = new THREE.DataTexture(d, N, N); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = maxAniso; t.needsUpdate = true; return t; };
    const g = new THREE.PlaneGeometry(SX, SZ); g.rotateX(-Math.PI / 2); g.attributes.uv.array.forEach((v, i, a) => { if (i % 2) a[i] = 1 - v; });
    const m = new THREE.MeshStandardMaterial({ map: T(px, true), normalMap: T(nm), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const p = part(0, { until: 6, from: "pop", par: true, lag: 1, dur: 0.1 }), o = mesh(g, m, 0, -0.41, 31); p.add(o, { keepShadow: true, mode: "slide" }); o.receiveShadow = true; p.done();
  }
  { // survey: a stake and batter boards at each corner, then string lines
    const p = part(0, { until: 2, from: "rise", gap: 0.45, dur: 0.6, label: "Surveying and staking out the building" });
    const corners = [[-X - 4, Z + 4], [X + 4, Z + 4], [X + 4, -Z - 4], [-X - 4, -Z - 4]];
    corners.forEach(([x, z]) => p.unit(() => {
      p.b(mat.orange).box(0.4, 3.4, 0.4, x, 1.1, z);
      p.b(mat.lumber).box(5, 0.6, 0.2, x - Math.sign(x) * 2.5, 2.4, z).box(0.2, 0.6, 5, x, 2.4, z - Math.sign(z) * 2.5);
    }));
    const line = new THREE.LineBasicMaterial({ color: 0xf47b20 });
    const sl = (q, r) => p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(q), V(r)]), line), { mode: "pop" });
    sl([-X - 6, 2.3, Z], [X + 6, 2.3, Z]); sl([X, 2.3, Z + 6], [X, 2.3, -Z - 6]); sl([-X - 6, 2.3, -Z], [X + 6, 2.3, -Z]); sl([-X, 2.3, Z + 6], [-X, 2.3, -Z - 6]);
    p.done();
  }
  { // construction fence, post by post
    const p = part(0, { until: 6, from: "rise", gap: 0.05, dur: 0.5, label: "Fencing the site" });
    const fx = 66, fz0 = -50, fz1 = 46, fh = 7;
    const side = (a, b) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0; t <= len; t += 10) { const k = t / len; p.c(mat.steelDark).rod([a[0] + (b[0] - a[0]) * k, -0.6, a[1] + (b[1] - a[1]) * k], [a[0] + (b[0] - a[0]) * k, fh - 0.4, a[1] + (b[1] - a[1]) * k], 0.18); }
      const geo = new THREE.PlaneGeometry(len, fh);
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.2, uv.getY(i) * fh / 1.2);
      const f = mesh(geo, mat.fence, (a[0] + b[0]) / 2, fh / 2 - 0.5, (a[1] + b[1]) / 2);
      f.rotation.y = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      p.add(f, { mode: "grow" });
    };
    side([-fx, fz1], [-24, fz1]); side([-16, fz1], [fx, fz1]); side([fx, fz1], [fx, fz0]); side([fx, fz0], [-fx, fz0]); side([-fx, fz0], [-fx, fz1]);
    p.done();
  }
  { // job trailer, hauled in
    const p = part(0, { until: 6, from: "slide", off: [60, 0, 0], dur: 2, par: true, label: "Setting up the job trailer" });
    p.unit(() => {
      p.b(mat.white).box(32, 9, 10, 88, 4.2, 22);
      p.b(mat.cabGlass).box(4, 2.6, 0.2, 80, 5.2, 27.1).box(4, 2.6, 0.2, 90, 5.2, 27.1).box(4, 2.6, 0.2, 98, 5.2, 27.1);
      p.b(mat.steelDark).box(3, 6.6, 0.2, 85, 3.2, 27.1).box(32.2, 0.5, 10.2, 88, 8.9, 22);
      p.b(mat.steel).box(5, 1.2, 4, 85, 0, 29.4).box(5, 0.6, 2, 85, 1.1, 28.4);
    });
    p.done();
  }
  { // WGC job sign facing the street
    const p = part(0, { until: 6, from: "rise", dur: 0.8, par: true });
    p.unit(() => {
      p.b(mat.lumber).box(0.6, 10, 0.6, 40, 4.4, 49.2).box(0.6, 10, 0.6, 60, 4.4, 49.2);
      p.add(mesh(new THREE.PlaneGeometry(22, 11), mat.sign, 50, 7.4, 49.55));
      p.b(mat.band).box(22.4, 11.4, 0.3, 50, 7.4, 49.3);
    });
    p.done();
  }
  /* ---------- vehicles: bodies lofted from real cross-sections (rounded nose, shoulder line, raked glass) ---------- */
  const VM = {
    head: M(0xf4f8ff, { emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.15 }), tail: M(0x9c1414, { roughness: 0.2, metalness: 0.1, emissive: 0x7a0808, emissiveIntensity: 0.45 }),
    rim: M(0xb9bec4, { metalness: 0.95, roughness: 0.22 }), rimDark: M(0x191b1e, { metalness: 0.6, roughness: 0.4 }), chrome: M(0xd9dde1, { metalness: 1, roughness: 0.12 }),
    orange: new THREE.MeshPhysicalMaterial({ color: 0xf47b20, metalness: 0.3, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xf1f2f3, metalness: 0.1, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0c1116, metalness: 0.1, roughness: 0.05, envMapIntensity: 1.5, clearcoat: 1, clearcoatRoughness: 0.02 }),
    trim: M(0x15171a, { roughness: 0.55 }), gloss: M(0x0b0c0e, { roughness: 0.18, metalness: 0.3 }),
    machine: new THREE.MeshPhysicalMaterial({ color: 0xf2a900, metalness: 0.1, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 }), // fresh equipment yellow
    grey: M(0x2c3034, { metalness: 0.4, roughness: 0.5 }), rod: M(0xe3e7ea, { metalness: 1, roughness: 0.14 }),
  };
  // a side profile [z, y] pushed out to a width along x
  const profileGeo = (pts, width, bevel = 0.3) => {
    const sh = new THREE.Shape();
    pts.forEach((q, i) => { if (q.arc) sh.absarc(q.arc[0], q.arc[1], q.arc[2], 0, Math.PI, false); else if (i === 0) sh.moveTo(q[0], q[1]); else sh.lineTo(q[0], q[1]); });
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 14 });
    g.rotateY(-Math.PI / 2); g.translate((width - bevel * 2) / 2, 0, 0);
    return g;
  };
  const soup = (p) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3)); return g; };
  // wheels: rounded tyre, dark barrel, five twin spokes and a machined lip; built once per size, facing +x
  const wheelSets = {};
  const wheelSet = (R, w, truck) => wheelSets[R + "_" + truck] || (wheelSets[R + "_" + truck] = (() => {
    const lath = (pts, n) => { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n); g.rotateZ(-Math.PI / 2); return g; };
    const r = truck ? R * 0.58 : R * 0.76, h = w / 2, out = [];
    out.push([lath([[r, -h], [R * 0.95, -h], [R, -h * 0.7], [R, h * 0.7], [R * 0.95, h], [r, h]], 36), mat.rubber]);
    out.push([lath([[0, h * 0.25], [r, h * 0.35], [r, h * 0.95]].reverse(), 28), truck ? VM.rim : VM.rimDark]);
    out.push([lath([[r * 0.93, h * 0.82], [r * 1.0, h * 1.02], [r * 1.03, h * 0.9]].reverse(), 36), VM.rim]);
    const hub = new THREE.CylinderGeometry(r * (truck ? 0.42 : 0.2), r * (truck ? 0.5 : 0.24), h * 0.7, 16); hub.rotateZ(-Math.PI / 2); hub.translate(h * 0.6, 0, 0); out.push([hub, VM.rim]);
    if (truck) for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, b = new THREE.CylinderGeometry(0.06, 0.06, 0.16, 6); b.rotateZ(Math.PI / 2); b.translate(h * 0.42, Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72); out.push([b, VM.chrome]); }
    else for (let i = 0; i < 5; i++) for (const k of [-0.13, 0.13]) { const s = new THREE.BoxGeometry(h * 0.22, r * 0.92, r * 0.1); s.translate(h * 0.8, r * 0.5, 0); s.rotateX(i * Math.PI * 0.4 + k); out.push([s, VM.rim]); }
    return out;
  })());
  const wheelsAt = (car, w, zs, big = false, R = big ? 1.7 : 1.22) => {
    const tw = big ? 1.0 : 0.78, set = wheelSet(R, tw, big);
    for (const z of zs) for (const sx of [-1, 1]) for (const [g, m] of set) { const o = mesh(g, m, sx * (w / 2 - tw / 2 - 0.02), R, z); if (sx < 0) o.rotation.y = Math.PI; car.add(o); }
  };
  /* L length, w width, R tyre, yb sill height, ax axle positions, top/belt [z, y] lines, cab [rear glass base, roof rear, roof front, windshield base],
     rw roof width, pil door-pillar positions, seam door gaps, roof = glass roof, clad = black lower cladding */
  const CARS = {
    sedan: { L: 16, w: 6.3, R: 1.18, yb: 0.6, ax: [-4.75, 4.95], rw: 0.70, cab: [-6.7, -2.6, 0.9, 4.3], pil: [-0.7], seam: [-3.3, -0.7, 2.9], roof: true,
      top: [[-8, 3.0], [-7.75, 3.4], [-6.7, 3.5], [-2.6, 4.6], [-0.5, 4.78], [0.9, 4.66], [4.3, 3.2], [6.6, 2.85], [7.6, 2.45], [8, 2.05]], belt: [[-8, 2.85], [-7.6, 3.2], [-5, 3.28], [0, 3.05], [4.3, 3.0], [6.6, 2.65], [7.6, 2.3], [8, 1.95]] },
    suv: { L: 15.6, w: 6.5, R: 1.24, yb: 0.82, ax: [-4.65, 4.75], rw: 0.76, cab: [-7.35, -6.5, 0.6, 3.8], pil: [-4.0, -0.7], seam: [-3.4, -0.7, 2.7], roof: true, clad: true, rails: true,
      top: [[-7.8, 3.3], [-7.6, 3.9], [-7.35, 4.1], [-6.5, 5.42], [-2, 5.68], [0.6, 5.5], [3.8, 3.85], [6.3, 3.5], [7.4, 3.1], [7.8, 2.6]], belt: [[-7.8, 3.15], [-7.4, 3.75], [-4, 3.75], [1, 3.55], [3.8, 3.62], [6.3, 3.3], [7.4, 2.95], [7.8, 2.5]] },
    pickup: { L: 19.2, w: 6.75, R: 1.4, yb: 1.15, ax: [-5.6, 6.1], rw: 0.76, cab: [-2.9, -2.45, 2.1, 4.5], pil: [0.0], seam: [-2.6, 0.0, 3.4], clad: true, bed: true,
      top: [[-9.6, 4.2], [-3.0, 4.36], [-2.9, 4.45], [-2.45, 6.25], [0, 6.45], [2.1, 6.28], [4.5, 4.62], [8, 4.35], [9.2, 4.05], [9.6, 3.6]], belt: [[-9.6, 4.1], [-2.9, 4.26], [4.5, 4.36], [8, 4.1], [9.2, 3.85], [9.6, 3.4]] },
  };
  const lineAt = (pts, z) => { let i = 1; while (i < pts.length - 1 && pts[i][0] < z) i++; const [a, b] = [pts[i - 1], pts[i]]; return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0]))); };
  const softAt = (pts, z, s = 0.3) => { let t = 0; for (let k = -3; k <= 3; k++) t += lineAt(pts, z + k * s / 3) * (4 - Math.abs(k)); return t / 16; };
  const section = (C, z) => { // half outline of the body at z, sill to roof centre
    const H = 1.6, e = Math.max(0, (Math.abs(z) - (C.L / 2 - 1.5)) / 1.5), hw = C.w / 2 * (1 - 0.2 * e * e);
    const b = softAt(C.belt, z), t = Math.max(b + 0.04, softAt(C.top, z, 0.22)), h = t - b, k = Math.min(1, h / H), y0 = C.yb + 0.25 * e, mix = (p, q, a) => p + (q - p) * a;
    const S = [[0.87, y0], [0.96, y0 + 0.2], [0.965, mix(y0, b, 0.4)], [1.0, mix(y0, b, 0.72)], [0.985, mix(y0, b, 0.9)], [0.945, b], [0.915, b + 0.02],
      [mix(0.8, C.rw + 0.03, k), b + h * 0.86], [mix(0.6, C.rw - 0.09, k), b + h * 0.965], [0.32, b + h * 0.995], [0, t]].map(([x, y]) => [x * hw, y]);
    for (const zc of C.ax) { const d = Math.abs(z - zc), Ra = C.R + 0.17; if (d < Ra) { const yl = C.R + Math.sqrt(Ra * Ra - d * d); for (let i = 0; i < 6; i++) if (S[i][1] < yl + i * 0.02) { S[i][1] = yl + i * 0.02; S[i][0] = hw * (i < 5 ? 1.004 : 0.97); } } }
    return S;
  };
  const carGeo = {};
  const makeCar = (type, paint) => {
    const C = CARS[type], { L, w } = C, car = new THREE.Group(), box = (m, sx, sy, sz, x, y, z, ry = 0) => { const o = mesh(UNIT, m, x, y, z); o.scale.set(sx, sy, sz); o.rotation.y = ry; car.add(o); };
    const G = carGeo[type] || (carGeo[type] = (() => {
      const zs = new Set(), n = small ? 44 : 72; for (let i = 0; i <= n; i++) zs.add(+(-L / 2 + L * i / n).toFixed(3));
      for (const zc of C.ax) for (const s of [-1, 1]) { zs.add(zc + s * (C.R + 0.169)); zs.add(zc + s * (C.R + 0.18)); }
      for (const z of [...C.cab, ...C.pil.flatMap((p) => [p - 0.13, p + 0.13])]) zs.add(z);
      const Z_ = [...zs].sort((a, b) => a - b), rows = Z_.map((z) => section(C, z)), R = rows[0].length, out = { paint: [], glass: [], trim: [], gloss: [] }, pos = [], idx = [];
      rows.forEach((S, i) => S.forEach(([x, y]) => pos.push(x, y, Z_[i])));
      const [c0, c1, c2, c3] = C.cab, cells = [];
      for (let i = 0; i < Z_.length - 1; i++) for (let j = 0; j < R - 1; j++) {
        const z = (Z_[i] + Z_[i + 1]) / 2, a = i * R + j, q = [a, a + R, a + R + 1, a + 1], cab = z > c0 && z < c3, hgt = rows[i][7][1] - rows[i][6][1];
        let m = "paint";
        if (j < 1 || (C.clad && j < 2 && z > -L / 2 + 0.6 && z < L / 2 - 0.6)) m = "trim";
        if (cab && j === 6 && hgt > 0.12) m = C.pil.some((p) => Math.abs(z - p) < 0.13) ? "gloss" : "glass";
        if (cab && j === 7 && (z > c2 || z < c1)) m = "gloss";
        if (cab && j >= 8 && (z > c2 || z < c1)) m = "glass";
        if (C.roof && j >= 8 && z > c1 + 0.5 && z < c2) m = "glass";
        idx.push(q[0], q[2], q[1], q[0], q[3], q[2]); cells.push(m);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
      const N = g.attributes.normal.array, geos = {};
      for (const m in out) { // both halves, split by material, normals kept smooth across the joints
        const P = [], Q = [];
        cells.forEach((c, ci) => { if (c !== m) return; const t = idx.slice(ci * 6, ci * 6 + 6);
          for (const v of t) { P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); Q.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); }
          for (const v of [t[0], t[2], t[1], t[3], t[5], t[4]]) { P.push(-pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); Q.push(-N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); } });
        if (P.length) { const s = soup(P); s.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(Q), 3)); geos[m] = s; }
      }
      const cap = []; // nose and tail panels
      for (const [S, z, s] of [[rows[0], -L / 2, -1], [rows.at(-1), L / 2, 1]]) for (let j = 0; j < R - 1; j++) { const [a, b] = [S[j], S[j + 1]], q = [[a[0], a[1]], [b[0], b[1]], [-b[0], b[1]], [-a[0], a[1]]], t = s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; for (const v of t) cap.push(q[v][0], q[v][1], z); }
      geos.cap = soup(cap); geos.cap.computeVertexNormals();
      const seam = []; // door gaps follow the body
      for (const z of C.seam) { const A = section(C, z - 0.028), B = section(C, z + 0.028); for (let j = 1; j < 5; j++) for (const s of [-1, 1]) { const o = 0.012, q = [[A[j], z - 0.028], [B[j], z + 0.028], [B[j + 1], z + 0.028], [A[j + 1], z - 0.028]].map(([p, zz]) => [s * (p[0] + o), p[1], zz]); for (const v of s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) seam.push(...q[v]); } }
      geos.seam = soup(seam); geos.seam.computeVertexNormals();
      return geos;
    })());
    for (const [k, m] of [["paint", paint], ["cap", paint], ["glass", VM.glass], ["trim", VM.trim], ["gloss", VM.gloss], ["seam", VM.trim]]) if (G[k]) car.add(mesh(G[k], m));
    for (const z of C.ax) { const t = new THREE.CylinderGeometry(C.R + 0.28, C.R + 0.28, w - 0.95, 24); t.rotateZ(Math.PI / 2); car.add(mesh(t, VM.trim, 0, C.R + 0.33, z)); }
    wheelsAt(car, w - 0.04, C.ax, false, C.R);
    const F = L / 2, yF = softAt(C.belt, F), yR = softAt(C.belt, -F), pk = type === "pickup", bw = w * 0.8;
    const mz = C.cab[3] - 0.75, my = softAt(C.belt, mz) + 0.28;
    for (const s of [-1, 1]) {
      const sf = section(C, F - 0.36)[4], sr = section(C, 0.36 - F)[4]; // lamps sit on the curve of the corner
      box(VM.head, 0.62, pk ? 0.4 : 0.15, 0.1, s * (sf[0] - 0.025), sf[1] - (pk ? 0.25 : 0.12), F - 0.38, s * 1.0);
      box(VM.tail, 0.62, pk ? 0.85 : 0.2, 0.1, s * (sr[0] - 0.025), pk ? sr[1] - 0.45 : yR - 0.22, 0.36 - F, -s * 1.0);
      if (pk) box(VM.head, 0.35, 0.95, 0.06, s * (bw * 0.43 + 0.12), yF - 0.72, F + 0.03);
      car.add(mesh(new RoundedBoxGeometry(0.55, 0.38, 0.42, 2, 0.13), paint, s * (w / 2 + 0.24), my, mz)); box(VM.gloss, 0.5, 0.1, 0.12, s * (w / 2 - 0.05), my - 0.16, mz);
      for (const z of [C.seam[0] + 0.55, C.seam[1] + 0.55]) { const S = section(C, z); box(VM.gloss, 0.04, 0.07, 0.55, s * (S[4][0] + 0.01), S[4][1] - 0.12, z); }
      if (C.rails) box(VM.gloss, 0.1, 0.12, 5.6, s * (w / 2 * 0.69), 5.5, -2.7);
    }
    box(VM.head, bw * 0.92, 0.05, 0.05, 0, yF - 0.06, F + 0.02);
    if (pk) { box(VM.gloss, bw * 0.86, 1.05, 0.1, 0, yF - 0.75, F + 0.02); for (const y of [0.5, 0.75, 1.0]) box(VM.rim, bw * 0.8, 0.05, 0.06, 0, yF - y, F + 0.08); }
    else box(VM.gloss, bw * 0.72, type === "suv" ? 0.55 : 0.3, 0.08, 0, C.yb + (type === "suv" ? 0.62 : 0.45), F + 0.02);
    if (!pk) box(VM.tail, bw * 0.96, 0.09, 0.05, 0, yR - 0.22, -F - 0.02);
    box(VM.trim, bw * 0.98, 0.34, 0.12, 0, C.yb + 0.42, -F - 0.02); box(VM.white, 1.0, 0.45, 0.04, 0, yR - (pk ? 1.7 : 0.85), -F - 0.05);
    if (C.bed) box(VM.trim, w - 1.0, 0.1, 6.3, 0, 4.36, -6.3); // tonneau cover
    return mergeByMat(car);
  };
  // bake a vehicle's static meshes into one mesh per material: ~100 draw calls become 6-9
  const mergeByMat = (root) => {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), groups = new Map(), drop = [];
    root.traverse((o) => {
      if (!o.isMesh || o.material.map) return; // keep textured decals as they are
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (!groups.has(o.material)) groups.set(o.material, []);
      groups.get(o.material).push(g); drop.push(o);
    });
    for (const o of drop) o.parent.remove(o);
    for (const [m, gs] of groups) {
      let n = 0; for (const g of gs) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let off = 0;
      for (const g of gs) { pos.set(g.attributes.position.array, off * 3); nor.set(g.attributes.normal.array, off * 3); off += g.attributes.position.count; g.dispose(); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      const mm = new THREE.Mesh(geo, m); mm.castShadow = m !== VM.glass && m !== mat.cabGlass; mm.receiveShadow = true; root.add(mm);
    }
    return root;
  };
  const decal = (tex, w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
  // aerodynamic truck cab: raked windshield, sloped hood, LED lamps, side glass, steps; `sleeper` adds the tall roof fairing
  const truckCab = (g, paint, sleeper) => {
    const add = (geo, m, x = 0, y = 0, z = 0, ry = 0, rx = 0) => { const o = mesh(geo, m, x, y, z); o.rotation.set(rx, ry, 0); g.add(o); return o; }, bx = (m, a, b, c, x, y, z, ry, rx) => add(new RoundedBoxGeometry(a, b, c, 2, Math.min(a, b, c) * 0.3), m, x, y, z, ry, rx);
    add(profileGeo([[8.2, 2.3], [7.2, 2.3], [7.2, 6.9], [12.1, 5.7], [12.7, 5.0], [12.8, 2.0], [11.05, 2.0], { arc: [9, 1.7, 2.05] }], 7.3, 0.4), paint);          // hood and fenders
    add(profileGeo(sleeper ? [[0.2, 2.4], [0.2, 12.4], [1.6, 12.9], [4.0, 11.9], [5.6, 10.2], [7.7, 6.9], [7.7, 2.4]] : [[2.7, 2.6], [2.7, 10.1], [5.3, 10.3], [7.6, 6.9], [7.6, 2.6]], 7.9, 0.4), paint);
    add(profileGeo(sleeper ? [[5.98, 10.05], [7.98, 6.95], [8.14, 7.05], [6.14, 10.15]] : [[5.72, 10.1], [7.86, 6.95], [8.02, 7.05], [5.88, 10.2]], 6.9, 0.05), VM.glass);
    for (const s of [-1, 1]) {
      const wg = new THREE.Shape(); wg.moveTo(3.6, 7.0); wg.lineTo(6.9, 7.0); wg.lineTo(5.3, 9.5); wg.lineTo(3.6, 9.5); wg.closePath();
      const sg = new THREE.ExtrudeGeometry(wg, { depth: 0.06, bevelEnabled: false }); sg.rotateY(-Math.PI / 2); add(sg, VM.glass, s * 3.98 + 0.03);
      bx(VM.gloss, 0.35, 1.9, 0.7, s * 4.75, 8.0, 7.3); bx(VM.gloss, 0.9, 0.12, 0.14, s * 4.3, 8.7, 7.2);
      bx(VM.gloss, 1.25, 0.85, 0.2, s * 2.85, 4.3, 13.08); bx(VM.head, 1.05, 0.2, 0.12, s * 2.85, 4.52, 13.2); bx(VM.head, 1.05, 0.12, 0.12, s * 2.85, 4.15, 13.2); bx(VM.head, 0.12, 0.3, 0.8, s * 3.66, 4.45, 12.3); bx(VM.trim, 0.5, 0.25, 1.6, s * 3.9, 2.2, 5.4); bx(VM.trim, 0.3, 0.25, 1.4, s * 4.0, 3.5, 5.4);
      bx(VM.gloss, 0.06, 0.12, 0.6, s * 3.97, 6.2, 4.4);
      if (sleeper) { bx(paint, 0.35, 2.6, 6.2, s * 3.75, 2.6, 0.2); bx(paint, 0.2, 8.6, 2.2, s * 3.8, 7.6, -0.7); } // side skirt and gap fairing
    }
    bx(VM.gloss, 3.9, 2.2, 0.2, 0, 3.8, 13.1); for (let y = 3.0; y < 4.8; y += 0.4) bx(VM.rim, 3.6, 0.09, 0.08, 0, y, 13.22);
    bx(VM.trim, 7.6, 1.0, 0.9, 0, 1.75, 12.85);
    for (let i = -2; i <= 2; i++) bx(VM.head, 0.35, 0.1, 0.15, i * 1.3, sleeper ? 12.65 : 10.45, sleeper ? 2.6 : 5.0);
  };
  const makeSemi = (kind) => { // tractor (in WGC orange) + 48-ft trailer: "van" with the logo, or "flat" carrying steel
    const g = new THREE.Group(), tr = new THREE.Group();
    truckCab(g, VM.orange, true);
    g.add(mesh(new THREE.BoxGeometry(2.8, 1, 19), VM.trim, 0, 2.3, -0.8));
    for (const s of [-1, 1]) { const t = mesh(new THREE.CylinderGeometry(0.95, 0.95, 3.6, 20), VM.chrome, s * 3.0, 2.3, -0.6); t.rotation.x = Math.PI / 2; g.add(t); }
    wheelsAt(g, 8.1, [9, -5, -9.4].map((z) => z + (z < 0 ? 1.8 : 0)), true);
    const TL = 48;
    if (kind === "van") {
      tr.add(mesh(new RoundedBoxGeometry(8.5, 10.2, TL, 2, 0.18), VM.white, 0, 9.3, -TL / 2));
      const lt = logoTex(256, "#f1f2f3", true);
      for (const sx of [-1, 1]) {
        const d = decal(lt, 30, 7.5); d.position.set(sx * 4.27, 9.6, -TL / 2); d.rotation.y = sx * Math.PI / 2; tr.add(d);
        tr.add(mesh(new RoundedBoxGeometry(0.15, 2.5, 25, 2, 0.05), VM.white, sx * 4.1, 2.9, -23)); // aero skirt
        tr.add(mesh(new THREE.BoxGeometry(0.06, 0.16, TL - 1), VM.tail, sx * 4.27, 4.45, -TL / 2));
        tr.add(mesh(new THREE.BoxGeometry(0.9, 0.3, 0.1), VM.tail, sx * 3.4, 3.8, -TL - 0.03));
      }
      for (const x of [-0.05, 0.05]) tr.add(mesh(new THREE.BoxGeometry(0.05, 9.4, 0.08), VM.trim, x * 2, 9.3, -TL - 0.02));
    } else {
      tr.add(mesh(new THREE.BoxGeometry(8.5, 0.6, TL), mat.steelDark, 0, 4.4, -TL / 2));
      for (const y of [0, 1]) for (let i = 0; i < 4; i++) for (const [a, b, dy] of [[0.9, 0.12, 0.54], [0.9, 0.12, -0.54], [0.12, 1.0, 0]]) tr.add(mesh(new THREE.BoxGeometry(a, b, 40), mat.steel, -2.4 + i * 1.6, 5.35 + y * 1.25 + dy, -TL / 2)); // real I-beams
      for (const z of [-10, -24, -38]) tr.add(mesh(new THREE.BoxGeometry(6.4, 2.6, 0.12), M(0xe9b53a), 0, 6.05, z));
    }
    tr.add(mesh(new THREE.BoxGeometry(2.6, 1.2, TL - 4), mat.steelDark, 0, 3.4, -TL / 2 - 2));
    for (const s of [-1.3, 1.3]) tr.add(mesh(new THREE.BoxGeometry(0.35, 3, 0.35), mat.steelDark, s, 2, -9));
    wheelsAt(tr, 8.5, [-TL + 5, -TL + 9.2], true);
    return { g: mergeByMat(g), tr: mergeByMat(tr) };
  };
  // a heap of dirt: a sphere pushed in and out by layered noise, so it reads as loose soil and not a smooth blob
  const heapGeo = (r, seed = 1, detail = small ? 10 : 20) => {
    const g = new THREE.IcosahedronGeometry(r, detail), a = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).normalize(); let n = 0, f = 2.3, k = 0.16;
      for (let o = 0; o < 4; o++) { n += k * Math.sin(v.x * f + seed * 1.7 + 1.9 * Math.sin(v.z * f * 1.1 + o)) * Math.cos(v.z * f * 1.2 - seed + 1.4 * Math.sin(v.y * f * 0.9 + o * 2)); f *= 2.3; k *= 0.55; }
      v.multiplyScalar(r * (1 + n)); a.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals(); return g;
  };
  const makeDump = () => {
    const g = new THREE.Group(); truckCab(g, VM.white, false);
    g.add(mesh(new THREE.BoxGeometry(3, 1.1, 23), VM.trim, 0, 2.5, -1));
    g.add(mesh(profileGeo([[-11.6, 4.0], [-12.2, 8.3], [2.3, 8.6], [4.6, 9.9], [4.8, 9.7], [2.2, 8.0], [1.4, 3.9]], 8.2, 0.12), VM.machine)); // steel body with a cab shield
    for (let z = -10.5; z < 1.5; z += 2.3) for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.25, 4.1, 0.35), VM.machine, s * 4.15, 6.2, z));
    for (const s of [-1, 1]) { g.add(mesh(new THREE.BoxGeometry(0.35, 0.35, 14), VM.machine, s * 4.1, 8.4, -4.9)); g.add(mesh(new THREE.BoxGeometry(0.7, 0.3, 0.1), VM.tail, s * 3, 3.3, -12.1)); g.add(mesh(new THREE.BoxGeometry(1.1, 0.12, 9), VM.trim, s * 3.5, 3.75, -7.3)); }
    const dirt = mesh(heapGeo(1, 5), mat.soil, 0, 8.3, -5); dirt.scale.set(3.6, 1.7, 6.3); g.add(dirt);
    wheelsAt(g, 8.1, [9, -5.4, -9.3], true);
    return mergeByMat(g);
  };
  const makeForklift = () => {
    const g = new THREE.Group(), bx = (m, a, b, c, x, y, z, rx = 0) => { const o = mesh(new RoundedBoxGeometry(a, b, c, 2, Math.min(a, b, c) * 0.25), m, x, y, z); o.rotation.x = rx; g.add(o); };
    g.add(mesh(profileGeo([[-3.9, 1.0], [-4.0, 3.4], [-3.4, 3.9], [-1.4, 3.8], [-1.0, 2.2], [1.2, 2.2], [1.5, 3.3], [2.4, 3.2], [2.5, 0.9]], 3.9, 0.22), VM.machine)); // rounded body, low floor
    bx(VM.grey, 3.9, 2.0, 0.9, 0, 2.1, -4.0);                                                                    // counterweight
    bx(VM.trim, 1.7, 0.4, 1.7, 0, 4.0, -2.2); bx(VM.trim, 1.7, 1.8, 0.4, 0, 5.0, -3.0, -0.12);                      // seat
    for (const s of [-1, 1]) { bx(VM.grey, 0.2, 4.4, 0.28, s * 1.75, 5.5, 1.35, -0.18); bx(VM.grey, 0.2, 4.0, 0.28, s * 1.75, 5.8, -3.2, 0.1); bx(VM.head, 0.4, 0.3, 0.2, s * 1.5, 7.4, 1.2); }
    for (let z = -2.9; z < 1; z += 0.55) bx(VM.grey, 3.6, 0.14, 0.18, 0, 7.75, z);
    for (const s of [-1, 1]) { bx(VM.grey, 0.32, 8.6, 0.45, s * 0.95, 4.8, 3.05); bx(VM.rod, 0.16, 6.5, 0.16, s * 0.6, 4.2, 2.95); bx(VM.trim, 0.45, 0.14, 3.9, s * 0.9, 0.9, 5.0); }
    bx(VM.trim, 3.4, 0.3, 0.2, 0, 1.5, 3.3); bx(VM.trim, 3.4, 0.3, 0.2, 0, 3.0, 3.3);
    bx(mat.lumber, 3.8, 0.5, 3.8, 0, 1.25, 5.2); g.add(mesh(new THREE.BoxGeometry(3.4, 2.6, 3.4), M(0xb08a5c, { roughness: 0.9 }), 0, 2.85, 5.2));
    wheelsAt(g, 4.3, [1.6], true, 1.1); wheelsAt(g, 4.1, [-2.7], true, 0.9);
    return mergeByMat(g);
  };
  // hydraulic excavator: shoes on the tracks, glazed cab, curved boom with rams, toothed bucket. Returns the moving boom.
  const makeExcavator = () => {
    const ex = new THREE.Group(), base = new THREE.Group();
    const put = (to, geo, m, x = 0, y = 0, z = 0) => { const o = mesh(geo, m, x, y, z); to.add(o); return o; }, bx = (to, m, a, b, c, x, y, z, rx = 0) => { const o = put(to, new RoundedBoxGeometry(a, b, c, 2, Math.min(a, b, c) * 0.25), m, x, y, z); o.rotation.x = rx; return o; };
    const ram = (to, x, a, b, r = 0.3) => { const A = new THREE.Vector3(x, a[1], a[0]), B = new THREE.Vector3(x, b[1], b[0]), L = A.distanceTo(B); for (const [m, rr, f0, f1] of [[VM.machine, r, 0, 0.6], [VM.rod, r * 0.55, 0.55, 1]]) { const c = put(to, new THREE.CylinderGeometry(rr, rr, L * (f1 - f0), 14), m); c.position.copy(A).lerp(B, (f0 + f1) / 2); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); } };
    for (const s of [-1, 1]) {
      const o = [[-6.6, 1.5], [-6.1, 0.5], [-5.2, 0.15], [5.2, 0.15], [6.1, 0.5], [6.6, 1.5], [6.1, 2.5], [5.2, 2.85], [-5.2, 2.85], [-6.1, 2.5]];
      put(base, profileGeo(o.map(([z, y]) => [z * 0.95, 0.12 + y * 0.93]), 1.5, 0.1), VM.trim, s * 3.4);
      const loop = o.concat([o[0]]); let c = 0; // shoes, evenly spaced around the track
      for (let i = 0; i < o.length; i++) { const [a, b] = [loop[i], loop[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (; c < l; c += 0.62) { const k = c / l, q = bx(base, VM.grey, 2.1, 0.16, 0.52, s * 3.4, a[1] + (b[1] - a[1]) * k, a[0] + (b[0] - a[0]) * k); q.rotation.x = -Math.atan2(b[1] - a[1], b[0] - a[0]); } c -= l; }
      for (const z of [-5.2, -3.1, -1, 1.1, 3.2, 5.2]) { const big = Math.abs(z) > 5, r = put(base, new THREE.CylinderGeometry(big ? 1.05 : 0.6, big ? 1.05 : 0.6, 1.7, 20), VM.grey, s * 3.4, big ? 1.5 : 1.0, z); r.rotation.z = Math.PI / 2; }
      bx(base, VM.machine, 1.75, 0.9, 7.4, s * 3.4, 1.75, 0);
    }
    bx(base, VM.grey, 5.4, 1.0, 4.4, 0, 2.3, 0); put(base, new THREE.CylinderGeometry(2.4, 2.4, 0.8, 32), VM.trim, 0, 3.1, 0);
    put(base, profileGeo([[-6.0, 3.6], [-6.2, 6.9], [-5.4, 7.4], [-1.2, 7.2], [-0.6, 5.6], [3.6, 5.2], [3.9, 4.6], [3.7, 3.6]], 8.4, 0.35), VM.machine);
    put(base, profileGeo([[-7.6, 3.9], [-7.9, 6.0], [-7.2, 6.9], [-5.6, 7.0], [-5.6, 3.6], [-7.0, 3.6]], 8.3, 0.4), VM.grey);                              // counterweight
    put(base, profileGeo([[-1.3, 5.2], [-1.3, 10.7], [2.3, 10.8], [3.7, 7.6], [3.8, 5.0]], 3.4, 0.22), VM.machine, -2.4);                                 // cab frame, then its glass
    put(base, profileGeo([[-0.9, 7.0], [-0.9, 10.3], [2.1, 10.4], [3.3, 7.5], [3.3, 6.2], [0.6, 6.2]], 3.62, 0.04), VM.glass, -2.4);
    put(base, profileGeo([[2.62, 10.35], [3.95, 7.55], [4.05, 5.5], [3.6, 5.5], [3.5, 7.5], [2.2, 10.35]], 2.9, 0.04), VM.glass, -2.4);
    for (const z of [-4.9, -4.3, -3.7, -3.1]) for (const s of [-1, 1]) bx(base, VM.trim, 0.06, 1.1, 0.28, s * 4.2, 5.9, z);
    for (const s of [-3.7, -1.1]) bx(base, VM.head, 0.5, 0.28, 0.2, s, 11.0, 2.2);
    for (const [a, b] of [[[4, 7.3, -5], [4, 9.0, -5]], [[4, 7.3, -1.6], [4, 9.0, -1.6]], [[4, 9.0, -5], [4, 9.0, -1.6]]]) { const A = V(a), B = V(b), c = put(base, new THREE.CylinderGeometry(0.07, 0.07, A.distanceTo(B), 8), VM.trim); c.position.copy(A).add(B).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); }
    { const c = put(base, new THREE.CylinderGeometry(0.22, 0.22, 1.7, 14), VM.trim, 2.6, 8.0, -4.4); c.castShadow = true; }
    mergeByMat(base); ex.add(base);
    const boom = new THREE.Group(); boom.position.set(1.0, 5.6, 2.2);
    const arm = new THREE.Group(), stick = new THREE.Group(); boom.add(arm); arm.add(stick);
    put(arm, profileGeo([[-0.7, -0.5], [0.8, -0.8], [6.6, 6.3], [13.3, 6.2], [14.1, 6.9], [13.4, 7.6], [8.6, 9.0], [5.2, 8.6], [-0.5, 0.9]], 1.35, 0.12), VM.machine);
    for (const x of [-0.95, 0.95]) ram(arm, x, [1.8, -1.6], [6.2, 6.0], 0.34);
    ram(arm, 0, [6.6, 9.6], [12.8, 9.4], 0.32);
    stick.position.set(0, 6.8, 13.4);
    put(stick, profileGeo([[-1.0, 2.4], [0.9, 1.0], [2.0, -7.6], [1.2, -7.9], [-0.7, -0.6]], 1.0, 0.1), VM.machine);
    ram(stick, 0, [1.6, 0.4], [2.5, -5.6], 0.24);
    put(stick, profileGeo([[2.2, -7.2], [2.9, -8.6], [2.5, -10.2], [0.9, -11.2], [-1.3, -10.6], [-1.2, -10.2], [0.5, -10.1], [1.1, -9.2], [1.0, -7.4]], 3.4, 0.1), VM.grey);
    for (const x of [-1.6, 1.6]) put(stick, profileGeo([[2.1, -7.4], [2.7, -8.7], [2.2, -10.2], [0.8, -11.0], [-1.1, -10.5], [0.9, -7.5]], 0.14, 0.02), VM.grey, x);
    for (let i = -2; i <= 2; i++) bx(stick, VM.rim, 0.3, 0.22, 0.9, i * 0.72, -10.45, -1.5, 0.15);
    mergeByMat(boom); ex.add(boom);
    return { ex, boom };
  };

  // excavator drives in from the street; its boom digs
  let boom = null, excavator = null;
  {
    const p = part(0, { until: 2, from: "slide", off: [-45, 0, 0], dur: 2.2, label: "Excavator mobilizing" });
    const made = makeExcavator(), ex = made.ex; boom = made.boom;
    ex.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    ex.position.set(-46.4, -0.5, 74); ex.rotation.y = Math.PI / 2; // tracks stop 7 ft short of the trench
    excavator = p.add(ex, { keepShadow: true });
    p.done();
  }
  { // trench dug toward the building, spoil piled on the far side from the excavator
    const p = part(0, { until: 2, from: "growz", dur: 3, label: "Digging the utility trench" });
    p.b(mat.soilDark).box(4, 0.12, 78, -30, -0.44, 66);
    for (let z = 102; z > Z + 4; z -= 7) {
      const s = mesh(heapGeo(2.4, z), mat.soil, -24.8 + Math.sin(z) * 0.4, -0.5, z);
      s.scale.set(1.1, 0.85 + 0.2 * Math.sin(z * 3), 1.9); p.pause(0.24); p.add(s, { mode: "pop", dur: 0.5 });
    }
    p.done();
  }
  { // sewer and water lines laid down the trench
    const p = part(0, { until: 2, from: "grow", gap: 0.6, dur: 2.4, label: "Laying the sewer and water lines" });
    p.c(mat.sewer).rod([-30.6, -0.1, 105], [-30.6, -0.1, Z + 1], 0.55);
    p.c(mat.water).rod([-29.2, -0.05, 105], [-29.2, -0.05, Z + 1], 0.32);
    p.done();
  }

  /* ================= 02 foundations ================= */
  // tower crane: goes up first, mast section by section, then the jib
  const CR = { x: -58, z: -40, H: 74 };
  const HOOK_Y = CR.H + 1.6;
  const PICK = { x: -12, z: -41, y: 0.9 };
  const DROP = {
    2: { x: 0, z: 18, y: ROOF - 1.6 },  // last row of roof joists
    3: { x: -2, z: -8, y: ROOF + 1.2 }, // middle rooftop unit onto its curb
    4: { x: 24, z: -31.5, y: 0 },       // back-wall panels at the foot of the wall
    5: { x: -28, z: 32, y: 0 },         // glass crates at the storefront
  };
  const CLEAR = 42;
  let jib = null, trolley = null, rig = null, cable = null;
  const loads = {};
  {
    const p = part(1, { until: 6, at: 0, from: "drop", gap: 0.3, dur: 0.7, label: "Erecting the tower crane" });
    const cx = CR.x, cz = CR.z, H = CR.H, s = 2.6;
    p.as("rise", () => p.b(mat.concrete).box(14, 2, 14, cx, -0.1, cz));
    const faces = [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]];
    for (let y0 = 0; y0 < H - 1; y0 += 10) p.unit(() => {
      const hgt = Math.min(10, H - y0);
      const lat = p.b(mat.orange);
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lat.box(0.45, hgt, 0.45, cx + a * s, y0 + hgt / 2 - 0.6, cz + c * s);
      for (let y = y0; y < y0 + hgt - 4; y += 5) faces.forEach(([[a0, c0], [a1, c1]], i) => { const yy = y + (i % 2 ? 2.5 : 0); lat.beam([cx + a0 * s, yy, cz + c0 * s], [cx + a1 * s, yy + 5, cz + c1 * s], 0.22).beam([cx + a0 * s, yy, cz + c0 * s], [cx + a1 * s, yy, cz + c1 * s], 0.2); });
    });
    jib = new THREE.Group(); jib.position.set(cx, H - 0.6, cz);
    const J = new Batch(mat.orange, UNIT, { slot: () => 0, mode: "drop", dur: 0 });
    J.box(7, 2.5, 7, 0, 1, 0);
    for (const sgn of [-1, 1]) { J.box(98, 0.35, 0.35, 45, 2.6, sgn * 1.4).box(42, 0.35, 0.35, -24, 2.6, sgn * 1.6); }
    J.box(98, 0.35, 0.35, 45, 5.4, 0);
    for (let x = -42; x < 93; x += 4) { J.beam([x, 2.6, -1.4], [x + 4, 5.4, 0], 0.18).beam([x, 2.6, 1.4], [x + 4, 5.4, 0], 0.18).beam([x, 2.6, -1.4], [x, 2.6, 1.4], 0.16); }
    J.beam([-1.5, 2.6, 0], [0, 16, 0], 0.5).beam([1.5, 2.6, 0], [0, 16, 0], 0.5);
    const jm = new THREE.InstancedMesh(UNIT, mat.orange, J.list.length); J.list.forEach((mm, i) => jm.setMatrixAt(i, mm)); jm.castShadow = true; jm.computeBoundingSphere(); jib.add(jm);
    const lines = new THREE.LineBasicMaterial({ color: 0x9aa1a9 });
    jib.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V([0, 16, 0]), V([70, 5.6, 0])]), lines));
    jib.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V([0, 16, 0]), V([-40, 3, 0])]), lines));
    for (let i = 0; i < 4; i++) { const cwb = mesh(new THREE.BoxGeometry(2, 4.5, 4.5), mat.concrete, -38 + i * 2.2, 0.4, 0); cwb.castShadow = true; jib.add(cwb); }
    const cab = mesh(new THREE.BoxGeometry(3.6, 3.6, 3.6), mat.white, 2.5, -0.8, 4.2); cab.castShadow = true; jib.add(cab);
    trolley = new THREE.Group(); trolley.position.set(55, 2.2, 0); jib.add(trolley);
    trolley.add(mesh(new THREE.BoxGeometry(2.6, 0.8, 3), mat.steelDark));
    cable = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([V([-0.3, 0, 0]), V([-0.3, -1, 0]), V([0.3, 0, 0]), V([0.3, -1, 0])]), lines);
    trolley.add(cable);
    rig = new THREE.Group(); trolley.add(rig);
    const block = mesh(new THREE.BoxGeometry(1.5, 2.2, 1.1), mat.yellow); block.castShadow = true; rig.add(block);
    rig.add(mesh(new THREE.TorusGeometry(0.45, 0.14, 6, 12, Math.PI * 1.4), mat.steelDark, 0, -1.5, 0));
    const sling = (pts) => new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts.flatMap((q) => [V([0, -1.8, 0]), V(q)])), lines);
    const mk = (bottom, build, pts) => { const g = new THREE.Group(); build(g); g.add(sling(pts)); g.userData.bottom = bottom; g.visible = false; g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); rig.add(g); return g; };
    loads[2] = mk(-7.2, (g) => { for (const y of [-6.9, -6.2]) for (const x of [-0.75, 0, 0.75]) g.add(mesh(new THREE.BoxGeometry(0.62, 0.62, 21), mat.steel, x, y, 0)); }, [[0, -5.9, -7], [0, -5.9, 7]]);
    loads[3] = mk(-10.4, (g) => { g.add(mesh(new THREE.BoxGeometry(8.4, 4.2, 6), mat.rtu, 0, -8.3, 0)); g.add(mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.4, 14), mat.fan, 1.8, -6, 0)); }, [[-4, -6.2, -2.8], [4, -6.2, -2.8], [-4, -6.2, 2.8], [4, -6.2, 2.8]]);
    loads[4] = mk(-7.6, (g) => { g.add(mesh(new THREE.BoxGeometry(22, 1.6, 3.4), M(0xe8dfcc, { roughness: 0.85 }), 0, -6.8, 0)); g.add(mesh(new THREE.BoxGeometry(0.8, 0.4, 3.8), mat.lumber, -8, -7.4, 0)); g.add(mesh(new THREE.BoxGeometry(0.8, 0.4, 3.8), mat.lumber, 8, -7.4, 0)); }, [[-8, -6, 0], [8, -6, 0]]);
    loads[5] = mk(-11.6, (g) => { g.add(mesh(new THREE.BoxGeometry(4, 6, 10), mat.lumber, 0, -8.6, 0)); g.add(mesh(new THREE.BoxGeometry(4.1, 0.5, 10.1), mat.steelDark, 0, -6.3, 0)); }, [[-2, -5.6, -5], [2, -5.6, -5], [-2, -5.6, 5], [2, -5.6, 5]]);
    p.add(jib, { keepShadow: true, dur: 1.4 });
    p.done();
  }
  { // laydown yard: dunnage, then deliveries
    const p = part(1, { until: 6, at: 3.5, from: "drop", gap: 0.3, dur: 0.8 });
    const { x, z } = PICK;
    for (const dz of [-8, 0, 8]) p.b(mat.lumber).box(30, 0.5, 0.9, x + 4, -0.3, z + dz);
    for (const [dx, h] of [[-8, 2], [-4.5, 1.4]]) p.unit(() => { for (let i = 0; i < 3; i++) p.b(mat.steel).box(0.62, 0.62, 21, x + dx + i * 0.75, -0.05 + 0.62 * h - 0.3, z); });
    p.b(mat.panel).box(3.4, 2.4, 22, x + 8, 1.1, z);
    p.b(mat.rtu).box(8.4, 4.2, 6, x + 16, 2, z - 2);
    p.b(mat.lumber).box(4, 6, 10, x + 21, 2.9, z + 3);
    p.done();
  }
  { // formwork, side by side
    const p = part(1, { until: 2, from: "rise", gap: 0.35, dur: 0.6, label: "Building the formwork" });
    p.b(mat.lumber).box(W + 2, 1.2, 0.3, 0, -0.1, Z + 0.9).box(0.3, 1.2, D + 2, X + 0.9, -0.1, 0).box(W + 2, 1.2, 0.3, 0, -0.1, -Z - 0.9).box(0.3, 1.2, D + 2, -X - 0.9, -0.1, 0);
    p.done();
  }
  { // spread footings with anchor bolts, one column line at a time
    const p = part(1, { from: "rise", gap: 0.11, dur: 0.6, label: "Pouring footings and setting anchor bolts" });
    XS.forEach((x) => ZS.forEach((z) => p.unit(() => {
      p.b(mat.concrete).box(6, 1, 6, x, -0.5, z);
      [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(([a, c]) => p.c(mat.steelDark).rod([x + a, -0.2, z + c], [x + a, 0.55, z + c], 0.08));
    })));
    p.done();
  }
  { // grade beams
    const p = part(1, { from: "growx", gap: 0.3, dur: 0.9, label: "Grade beams" });
    p.b(mat.concrete).box(W, 0.9, 1.4, 0, -0.5, Z).box(W, 0.9, 1.4, 0, -0.5, -Z);
    p.as("growz", () => p.b(mat.concrete).box(1.4, 0.9, D, X, -0.5, 0).box(1.4, 0.9, D, -X, -0.5, 0));
    p.done();
  }
  { // rebar mat, bar by bar
    const p = part(1, { from: "rise", gap: 0.022, dur: 0.45, label: "Tying the rebar mat" });
    for (let x = -X + 1.5; x <= X - 1.5; x += 2) p.b(mat.rebar).box(0.14, 0.14, D - 2, x, -0.28, 0);
    for (let z = -Z + 1.5; z <= Z - 1.5; z += 2) p.b(mat.rebar).box(W - 2, 0.14, 0.14, 0, -0.22, z);
    p.done();
  }
  { // slab on grade, poured across
    const p = part(1, { from: "growx", dur: 2.8, label: "Pouring the slab on grade" });
    p.b(mat.concrete).box(W + 1.4, 0.6, D + 1.4, 0, -0.24, 0);
    const ao = mesh(new THREE.PlaneGeometry(W + 44, D + 44), mat.ao, 0, -0.38, 0); ao.rotation.x = -Math.PI / 2;
    p.add(ao, { mode: "pop", keepShadow: true });
    p.done();
  }

  /* ================= 03 steel structure ================= */
  const ibeamX = (b, x0, x1, y, z, d = 1.4, f = 0.75) => { const L = x1 - x0, cx = (x0 + x1) / 2; b.box(L, 0.09, f, cx, y - 0.05, z).box(L, 0.09, f, cx, y - d + 0.05, z).box(L, d - 0.1, 0.07, cx, y - d / 2, z); };
  const ibeamZ = (b, z0, z1, y, x, d = 1.2, f = 0.65) => { const L = z1 - z0, cz = (z0 + z1) / 2; b.box(f, 0.09, L, x, y - 0.05, cz).box(f, 0.09, L, x, y - d + 0.05, cz).box(0.07, d - 0.1, L, x, y - d / 2, cz); };
  { // columns, set one at a time onto the anchor bolts
    const p = part(2, { gap: 0.15, dur: 0.8, label: "Setting the steel columns" });
    ZS.forEach((z) => XS.forEach((x) => p.unit(() => {
      const b = p.b(mat.steel);
      b.box(0.85, ROOF, 0.09, x, ROOF / 2, z - 0.4).box(0.85, ROOF, 0.09, x, ROOF / 2, z + 0.4).box(0.07, ROOF, 0.72, x, ROOF / 2, z);
      p.b(mat.steelDark).box(1.7, 0.12, 1.7, x, 0.06, z).box(1.2, 0.1, 1.2, x, ROOF + 0.05, z);
    })));
    p.done();
  }
  { // masonry stair & elevator core rises alongside the steel
    const p = part(2, { from: "grow", par: true, lag: 1.5, dur: 9, label: "" });
    p.b(mat.block).box(11, ROOF + 6, 9, 34, (ROOF + 6) / 2, -20.5);
    p.done();
  }
  const floorFraming = (y, stage, level, craneLast = false) => {
    { // girders and beams, bay by bay
      const p = part(stage, { gap: 0.06, dur: 0.7, label: `${level} beams`, cut: y === ROOF });
      const b = p.b(mat.steel);
      ZS.forEach((z) => { for (let i = 0; i < 4; i++) p.unit(() => ibeamX(b, XS[i], XS[i + 1], y, z)); });
      XS.forEach((x) => { for (let i = 0; i < 3; i++) p.unit(() => ibeamZ(b, ZS[i], ZS[i + 1], y, x)); });
      p.done();
    }
    for (let r = 0; r < 3; r++) { // bar joists, one at a time, bay row by bay row
      const isCrane = craneLast && r === 2;
      const p = part(stage, isCrane ? { crane: true, gap: 0.05, dur: 0.6, label: "Crane sets the last row of roof joists", cut: true } : { gap: 0.035, dur: 0.6, label: `${level} bar joists`, cut: y === ROOF });
      const b = p.b(mat.joist);
      const z0 = ZS[r] + 0.4, z1 = ZS[r + 1] - 0.4, dep = 1.5;
      for (let x = -X + 2.5; x < X - 1; x += 4.2) {
        if (XS.some((cx) => Math.abs(cx - x) < 0.8)) continue;
        p.unit(() => {
          b.box(0.32, 0.18, z1 - z0, x, y - 0.12, (z0 + z1) / 2).box(0.32, 0.16, z1 - z0 - 1.4, x, y - dep, (z0 + z1) / 2);
          let up = true;
          for (let z = z0 + 0.7; z < z1 - 0.7; z += 1.6) { const zn = Math.min(z + 1.6, z1 - 0.7); b.beam([x, up ? y - dep : y - 0.12, z], [x, up ? y - 0.12 : y - dep, zn], 0.09); up = !up; }
        });
      }
      p.done();
    }
  };
  floorFraming(L2, 2, "Second-floor");
  { // second-floor deck, sheet by sheet, then the concrete topping
    const p = part(2, { gap: 0.07, dur: 0.6, label: "Laying the second-floor metal deck" });
    for (let x = -X; x < X; x += 7) p.b(mat.deck).box(7, 0.16, D + 1, x + 3.5, L2 + 0.08, 0);
    p.done();
  }
  { const p = part(2, { from: "growx", dur: 2.4, label: "Pouring the second-floor slab" }); p.b(mat.concreteLight).box(W + 0.6, 0.38, D + 0.6, 0, L2 + 0.36, 0); p.done(); }
  floorFraming(ROOF, 2, "Roof", true);
  { // X-bracing in the end bays
    const p = part(2, { gap: 0.08, dur: 0.6, label: "Bracing the frame" });
    const b = p.c(mat.steelDark), r = 0.1;
    [[-X, -21], [21, X]].forEach(([x0, x1]) => { [[0, L2], [L2, ROOF]].forEach(([y0, y1]) => p.unit(() => { b.rod([x0, y0 + 0.5, -Z], [x1, y1 - 1, -Z], r).rod([x1, y0 + 0.5, -Z], [x0, y1 - 1, -Z], r); })); });
    [-X, X].forEach((x) => [[0, L2], [L2, ROOF]].forEach(([y0, y1]) => p.unit(() => { b.rod([x, y0 + 0.5, -9], [x, y1 - 1, 9], r).rod([x, y0 + 0.5, 9], [x, y1 - 1, -9], r); })));
    p.done();
  }

  /* ================= 04 roof ================= */
  { // roof deck, sheet by sheet
    const p = part(3, { gap: 0.07, dur: 0.6, label: "Laying the roof deck", cut: true });
    for (let x = -X; x < X; x += 7) p.b(mat.roofDeck).box(7, 0.16, D + 1, x + 3.5, ROOF + 0.08, 0);
    p.done();
  }
  { // membrane rolled out
    const p = part(3, { from: "growx", gap: 0.9, dur: 1.4, label: "Rolling out the roof membrane", cut: true });
    [-Z + 6.8, -Z + 20.3, -Z + 33.8, -Z + 47.3].forEach((z, i) => p.b(mat.membrane).box(W + 0.6, 0.35, 13.6, 0, ROOF + 0.36 + (i % 2) * 0.06, z));
    p.done();
  }
  const rtu = (p, x, z) => p.unit(() => {
    p.b(mat.steelDark).box(9, 0.8, 6.6, x, ROOF + 0.9, z);
    p.b(mat.rtu).box(8.4, 4.2, 6, x, ROOF + 3.3, z).box(3, 1.2, 6, x - 4.2, ROOF + 2, z);
    p.c(mat.fan).box(2.6, 0.4, 2.6, x + 1.8, ROOF + 5.55, z - 1.3).box(2.6, 0.4, 2.6, x + 1.8, ROOF + 5.55, z + 1.4);
    p.b(mat.duct).box(2, 2, 2, x - 1.8, ROOF + 1.6, z);
    for (let k = 0; k < 6; k++) p.b(mat.steelDark).box(0.08, 0.16, 5.2, x + 4.24, ROOF + 1.9 + k * 0.5, z).box(7.6, 0.16, 0.08, x, ROOF + 1.9 + k * 0.5, z + 3.02);
    p.b(mat.steelDark).box(2.9, 0.08, 0.08, x + 1.8, ROOF + 5.8, z - 1.3).box(0.08, 0.08, 2.9, x + 1.8, ROOF + 5.8, z - 1.3).box(2.9, 0.08, 0.08, x + 1.8, ROOF + 5.8, z + 1.4).box(0.08, 0.08, 2.9, x + 1.8, ROOF + 5.8, z + 1.4);
    p.c(mat.yellow).rod([x - 4.6, ROOF + 0.4, z + 2.4], [x - 4.6, ROOF + 2.4, z + 2.4], 0.1);
  });
  { // curbs, hatch, drains, then the first rooftop units
    const p = part(3, { gap: 0.6, dur: 0.8, label: "Setting curbs, hatch and rooftop units", cut: true });
    p.unit(() => p.b(mat.steelDark).box(3, 1, 3, 20, ROOF + 0.9, -16).box(1.2, 0.3, 1.2, -30, ROOF + 0.55, -14).box(1.2, 0.3, 1.2, 30, ROOF + 0.55, 14));
    rtu(p, -24, 6); rtu(p, 16, 8);
    p.done();
  }
  { const p = part(3, { crane: true, dur: 0.6, label: "Crane sets the last rooftop unit", cut: true }); rtu(p, -2, -8); p.done(); }

  /* ================= 05 envelope & MEP ================= */
  { // ductwork: trunk lines, then branches
    for (const y of [L2, ROOF]) { // the top floor's run is its own piece, so Explore's cutaway can lift it with the roof
      const p = part(4, { from: "growx", gap: 0.35, dur: 1.2, label: "Hanging the ductwork", cut: y === ROOF });
      p.b(mat.duct).box(W - 12, 2.2, 3.4, 0, y - 3.4, -1);
      p.as("growz", () => { for (const x of [-31, -10, 10, 31]) p.b(mat.duct).box(1.8, 1.4, D - 12, x, y - 3.2, 0); });
      p.done();
    }
  }
  { // sprinkler mains and branch lines
    for (const y of [L2, ROOF]) {
      const p = part(4, { from: "grow", gap: 0.03, dur: 0.7, label: "Running the sprinkler piping", cut: y === ROOF });
      for (const z of [-15, 15]) {
        p.c(mat.pipe).rod([-X + 2, y - 2.1, z], [X - 2, y - 2.1, z], 0.32);
        for (let x = -X + 5; x < X - 3; x += 10) p.c(mat.pipe).rod([x, y - 2.1, z - 7], [x, y - 2.1, z + 7], 0.14);
      }
      p.done();
    }
  }
  { // electrical gear, conduit and plumbing risers
    const p = part(4, { from: "grow", gap: 0.12, dur: 0.8, label: "Electrical gear, conduit and plumbing risers" });
    p.as("rise", () => p.b(mat.gear).box(9, 7.5, 2.6, -30, 3.75, -Z + 2.4));
    for (let i = 0; i < 6; i++) p.c(mat.conduit).rod([-33.5 + i * 1.2, 7.5, -Z + 2.4], [-33.5 + i * 1.2, L2 - 0.4, -Z + 2.4], 0.12);
    p.c(mat.water).rod([27, 0, -15], [27, ROOF, -15], 0.25);
    p.c(mat.sewer).rod([28.2, 0, -15], [28.2, ROOF + 3, -15], 0.35);
    p.done();
  }
  // wall frames: E/W sides, the two front wings either side of the portico, and helpers to place things on a wall
  const frameOf = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), rot = Math.atan2(-dz, dx); return { a, b, ux: dx / len, uz: dz / len, nx: Math.sin(rot), nz: Math.cos(rot), rot, len }; };
  const onWall = (F, u, v, o) => [F.a[0] + F.ux * u + F.nx * o, v, F.a[1] + F.uz * u + F.nz * o];
  const BASE_H = L2 + 0.5;
  const FR = { E: frameOf([X, Z], [X, -Z]), W: frameOf([-X, -Z], [-X, Z]), FL: frameOf([-X, Z], [-21, Z]), FRt: frameOf([21, Z], [X, Z]) };
  const WIN = { // [u0, v0, u1, v1, arch]: tall steel windows below, arched windows above
    E: [9, 27, 45].flatMap((u) => [[u - 3.5, 3, u + 3.5, 11.5], [u - 3, 17.5, u + 3, 26, true]]),
    W: [9, 27, 45].flatMap((u) => [[u - 3.5, 3, u + 3.5, 11.5], [u - 3, 17.5, u + 3, 26, true]]),
    FL: [[9, 3, 15, 11.5], [9.3, 17.5, 14.7, 26, true]],
    FRt: [[6, 3, 12, 11.5], [6.3, 17.5, 11.7, 26, true]],
  };
  { // rusticated stone base, course by course from one end
    const p = part(4, { from: "reveal", gap: 0.5, dur: 2.6, label: "Laying the rusticated stone base" });
    for (const k in FR) p.add(wall(FR[k].a, FR[k].b, BASE_H, WIN[k].filter((w) => w[3] <= BASE_H), rustic, 0.6, 0.45));
    p.done();
  }
  { // limestone upper walls with Roman-arched openings
    const p = part(4, { from: "reveal", gap: 0.5, dur: 2.6, label: "Setting the limestone walls and arches" });
    for (const k in FR) p.add(wall(FR[k].a, FR[k].b, PAR - BASE_H, WIN[k].filter((w) => w[1] >= BASE_H).map(([u0, v0, u1, v1, a]) => [u0, v0 - BASE_H, u1, v1 - BASE_H, a]), lime, 0.45, 0.55, BASE_H));
    p.done();
  }
  { // belt course, pilasters, keystones, the cornice with its dentils, and the exposed steel lintel over the entry
    const p = part(4, { from: "growx", gap: 0.3, dur: 1.1, label: "Belt course, pilasters and cornice" });
    for (const k in FR) {
      const F = FR[k];
      p.unit(() => p.b(lime).box(F.len + 0.8, 0.7, 0.75, ...onWall(F, F.len / 2, BASE_H + 0.1, 1.05), F.rot));
    }
    p.as("grow", () => {
      for (const k in FR) {
        const F = FR[k], us = k === "E" || k === "W" ? [0.9, 18, 36, 53.1] : [0.9, F.len - 0.9];
        p.unit(() => { for (const u of us) { const h = PAR - 1.6 - (BASE_H + 0.45); p.b(lime).box(1.8, h, 0.5, ...onWall(F, u, BASE_H + 0.45 + h / 2, 1.15), F.rot); p.b(lime).box(2.4, 0.6, 0.75, ...onWall(F, u, PAR - 1.3, 1.25), F.rot); } });
      }
    });
    for (const k in FR) {
      const F = FR[k];
      p.unit(() => {
        p.b(lime).box(F.len + 1.2, 0.5, 0.9, ...onWall(F, F.len / 2, PAR - 1.0, 1.2), F.rot);
        p.b(lime).box(F.len + 2.0, 0.55, 1.5, ...onWall(F, F.len / 2, PAR - 0.48, 1.45), F.rot);
        p.b(lime).box(F.len + 2.6, 0.45, 2.0, ...onWall(F, F.len / 2, PAR + 0.02, 1.7), F.rot);
        for (let u = 0.6; u < F.len; u += 0.95) p.b(lime).box(0.42, 0.42, 0.5, ...onWall(F, u, PAR - 1.47, 1.2), F.rot);
      });
    }
    p.unit(() => { // black steel lintel with bolted plates across the glass entry: the industrial note in the classical front
      p.b(blackSteel).box(42, 0.12, 0.9, 0, L2 + 1.9, Z + 1.35).box(42, 0.12, 0.9, 0, L2 + 0.3, Z + 1.35).box(42, 1.5, 0.1, 0, L2 + 1.1, Z + 1.35);
      for (let x = -19; x <= 19; x += 4.75) p.b(blackSteel).box(0.9, 1.5, 0.12, x, L2 + 1.1, Z + 1.82);
    });
    p.done();
  }
  { // back wall: the crane brings precast panels, then they go on end to end
    const p = part(4, { crane: true, from: "reveal", dur: 3.2, label: "Crane sets the precast panels; back wall goes on" });
    p.add(wall([X, -Z], [-X, -Z], PAR, [[12, 0.05, 24, 14], [30, 0.05, 42, 14], [60, 0.05, 64, 8]], lime));
    p.done();
  }

  /* ================= 06 storefront, glazing & finishes ================= */
  { // black steel windows: frames, factory-style muntins, fan-lights in the arches, limestone sills and keystones
    const p = part(5, { from: "pop", gap: 0.12, dur: 0.5, label: "Glazing the black steel windows" });
    const glaze = (F, [u0, v0, u1, v1, arch]) => p.unit(() => {
      const gm = mesh(new THREE.ShapeGeometry(opening(THREE.Shape, u0, v0, u1, v1, arch), 16), mat.glass, ...onWall(F, 0, 0, 0.78));
      gm.rotation.y = F.rot; p.add(gm);
      const o = 0.82, t = 0.2, top = arch ? v1 - (u1 - u0) / 2 : v1, uc = (u0 + u1) / 2, rw = (u1 - u0) / 2;
      const bar = (ua, va, ub, vb, th = t) => {
        if (Math.abs(ua - ub) < 1e-3) p.b(blackSteel).box(th, Math.abs(vb - va), 0.28, ...onWall(F, ua, (va + vb) / 2, o), F.rot);
        else if (Math.abs(va - vb) < 1e-3) p.b(blackSteel).box(Math.abs(ub - ua), th, 0.28, ...onWall(F, (ua + ub) / 2, va, o), F.rot);
        else p.b(blackSteel).beam(onWall(F, ua, va, o), onWall(F, ub, vb, o), th, 0.28);
      };
      bar(u0, v0, u0, top, 0.32); bar(u1, v0, u1, top, 0.32); bar(u0, v0, u1, v0, 0.32); bar(u0, top, u1, top, 0.28);
      for (let k = 1; k < 3; k++) bar(u0 + (k * (u1 - u0)) / 3, v0, u0 + (k * (u1 - u0)) / 3, top);
      const n = Math.max(2, Math.round((top - v0) / 2.2));
      for (let j = 1; j < n; j++) bar(u0, v0 + (j * (top - v0)) / n, u1, v0 + (j * (top - v0)) / n);
      if (arch) {
        let pu = u1, pv = top;
        for (let i = 1; i <= 10; i++) { const a = (Math.PI * i) / 10, qu = uc + rw * Math.cos(a), qv = top + rw * Math.sin(a); bar(pu, pv, qu, qv, 0.3); pu = qu; pv = qv; }
        for (const i of [2, 5, 8]) { const a = (Math.PI * i) / 10; bar(uc, top, uc + rw * Math.cos(a), top + rw * Math.sin(a)); }
        p.b(lime).box(1.3, 1.9, 0.7, ...onWall(F, uc, v1 + 0.45, 1.1), F.rot); // keystone
      } else p.b(blackSteel).box(u1 - u0 + 1.4, 0.55, 0.3, ...onWall(F, uc, v1 + 0.35, 1.1), F.rot); // steel lintel
      p.b(lime).box(u1 - u0 + 1.2, 0.35, 0.9, ...onWall(F, uc, v0 - 0.15, 1.15), F.rot); // sill
    });
    for (const k of ["FL", "FRt", "E", "W"]) for (const w of WIN[k]) glaze(FR[k], w);
    p.done();
  }
  // the portico: a temple front for Western General Contracting, with a weathering-steel coffered ceiling
  const PX = [-20, -12, -4, 4, 12, 20], PZ = Z + 8.2, STY = 0.8;
  const SHAFT = (() => { // fluted, with a slight taper (entasis)
    const g = new THREE.CylinderGeometry(1.02, 1.2, 1, 120, 1, true), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), z = a.getZ(i), f = 1 - 0.055 * Math.pow(Math.max(0, Math.cos(Math.atan2(z, x) * 20)), 2); a.setX(i, x * f); a.setZ(i, z * f); }
    g.computeVertexNormals(); return g;
  })();
  const lathe = (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 48);
  const BASEG = lathe([[0, 0], [1.55, 0], [1.6, 0.12], [1.5, 0.3], [1.32, 0.42], [1.26, 0.5], [1.22, 0.62], [0, 0.62]]);
  const CAPG = lathe([[0, 0], [1.04, 0], [1.1, 0.08], [1.05, 0.18], [1.07, 0.24], [1.42, 0.62], [1.48, 0.72], [0, 0.72]]);
  const SH0 = STY + 0.55 + 0.62, SH1 = 24.7, CAP1 = SH1 + 0.72 + 0.5; // shaft bottom/top, top of the abacus
  const ENT = { a: CAP1 + 1.8, f: CAP1 + 1.8 + 2.4 }; // tops of architrave and frieze
  const CORN = ENT.f + 1.5, DEP = PZ + 3.1 - Z; // cornice top; portico depth from the wall to the cornice face
  { // stylobate and steps
    const p = part(5, { from: "rise", gap: 0.3, dur: 0.7, label: "Building the stylobate and steps" });
    p.b(marble).box(46, STY + 0.4, 9.6, 0, (STY - 0.4) / 2, Z + 4.8);
    for (let k = 1; k <= 3; k++) { const top = STY - 0.33 * k; p.b(marble).box(46 + k * 0.01, top + 0.4, 0.95, 0, (top - 0.4) / 2, Z + 9.6 + 0.95 * (k - 0.5)); }
    p.done();
  }
  { const p = part(5, { from: "rise", gap: 0.15, dur: 0.6, label: "Setting the column bases" });
    for (const x of PX) p.unit(() => { p.b(marble).box(3.3, 0.55, 3.3, x, STY + 0.275, PZ); p.b(marble, BASEG).box(1, 1, 1, x, STY + 0.55, PZ); });
    p.done(); }
  { const p = part(5, { from: "grow", gap: 0.2, dur: 1.3, label: "Raising the fluted columns" });
    for (const x of PX) p.b(marble, SHAFT).box(1, SH1 - SH0, 1, x, (SH0 + SH1) / 2, PZ);
    p.as("grow", () => { for (const x of [-20, 20]) p.b(lime).box(2.6, SH1 - STY + 1.2, 1.4, x, (SH1 + 1.2 + STY) / 2, Z + 1.6); }); // antae against the wall
    p.done(); }
  { const p = part(5, { from: "drop", gap: 0.15, dur: 0.7, label: "Setting the capitals" });
    for (const x of PX) p.unit(() => { p.b(marble, CAPG).box(1, 1, 1, x, SH1, PZ); p.b(marble).box(3.3, 0.5, 3.3, x, SH1 + 0.97, PZ); });
    p.done(); }
  { // weathering-steel coffered ceiling hung from exposed black steel beams
    const p = part(5, { from: "drop", gap: 0.12, dur: 0.6, label: "Steel beams and the Corten coffered ceiling" });
    const bz0 = Z + 1.0, bz1 = PZ - 1.65, bl = bz1 - bz0, bc = (bz0 + bz1) / 2;
    for (const x of PX) p.unit(() => { p.b(blackSteel).box(0.1, 1.3, bl, x, CAP1 - 0.25, bc).box(0.7, 0.12, bl, x, CAP1 + 0.34, bc).box(0.7, 0.12, bl, x, CAP1 - 0.84, bc); });
    p.b(corten).box(44, 0.4, bl + 0.4, 0, CAP1 + 0.62, bc);
    p.unit(() => { for (let x = -18; x <= 18; x += 4) for (const z of [Z + 2.6, Z + 5.4]) p.b(corten).box(3.2, 0.4, 2.4, x, CAP1 + 0.25, z); });
    p.done();
  }
  { // entablature: architrave, frieze carved with the company name, cornice with dentils
    const p = part(5, { from: "growx", gap: 0.4, dur: 1.2, label: "Entablature and the WGC frieze" });
    p.b(lime).box(46, 1.8, 3.2, 0, CAP1 + 0.9, PZ);
    for (const x of [-22.4, 22.4]) p.b(lime).box(1.6, 1.8, DEP - 1.3, x, CAP1 + 0.9, Z + (DEP - 1.3) / 2);
    p.b(lime).box(45.6, 2.4, 2.9, 0, ENT.a + 1.2, PZ);
    for (const x of [-22.2, 22.2]) p.b(lime).box(1.6, 2.4, DEP - 1.5, x, ENT.a + 1.2, Z + (DEP - 1.5) / 2);
    const fc = document.createElement("canvas"); fc.width = 2048; fc.height = 128;
    const g = fc.getContext("2d");
    g.fillStyle = "#e7dcc7"; g.fillRect(0, 0, 2048, 128);
    g.font = "600 84px 'Times New Roman', Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
    const txt = "W E S T E R N   G E N E R A L   C O N T R A C T I N G";
    g.fillStyle = "rgba(255,255,255,.55)"; g.fillText(txt, 1024, 68); // carved: light lower lip, dark cut
    g.fillStyle = "#3b3125"; g.fillText(txt, 1024, 64);
    const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = maxAniso;
    document.fonts?.ready.then(() => { ft.needsUpdate = true; });
    p.add(mesh(new THREE.PlaneGeometry(42, 2.6), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.85 }), 0, ENT.a + 1.2, PZ + 1.47));
    p.as("growx", () => {
      p.b(lime).box(47.4, 0.55, DEP - 0.6, 0, ENT.f + 0.27, Z + (DEP - 0.6) / 2);
      p.b(lime).box(48.4, 0.5, DEP + 0.2, 0, ENT.f + 0.8, Z + (DEP + 0.2) / 2);
      p.b(lime).box(49.2, 0.45, DEP + 0.8, 0, CORN - 0.22, Z + (DEP + 0.8) / 2);
    });
    p.as("pop", () => p.unit(() => { for (let x = -22.8; x <= 22.8; x += 0.95) p.b(lime).box(0.42, 0.42, 0.5, x, ENT.f - 0.15, PZ + 1.6); }));
    p.done();
  }
  { // pediment with a bronze WGC medallion, raking cornices and a standing-seam steel roof
    const p = part(5, { from: "rise", gap: 0.35, dur: 1.0, label: "Raising the pediment" });
    const PH = 8.6, HW = 24.6;
    const tri = new THREE.Shape(); tri.moveTo(-HW, 0); tri.lineTo(HW, 0); tri.lineTo(0, PH); tri.closePath();
    const pg = new THREE.ExtrudeGeometry(tri, { depth: DEP + 0.6, bevelEnabled: false });
    p.add(mesh(pg, lime, 0, CORN, Z));
    const slope = Math.atan2(PH, HW), rl = Math.hypot(PH, HW);
    for (const sx of [-1, 1]) {
      const rc = mesh(new THREE.BoxGeometry(rl + 1.6, 0.9, 1.4), lime, sx * HW / 2, CORN + PH / 2 + 0.3, Z + DEP + 0.9); rc.rotation.z = -sx * slope; p.add(rc);
      const rf = mesh(new THREE.BoxGeometry(rl + 2.2, 0.25, DEP + 2.2), mat.steelDark, sx * HW / 2, CORN + PH / 2 + 0.95, Z + (DEP + 0.6) / 2 + 0.3); rf.rotation.z = -sx * slope; p.add(rf);
    }
    const disc = mesh(new THREE.CircleGeometry(3.05, 64), new THREE.MeshStandardMaterial({ map: logoTex(512, "#1b1c1e"), metalness: 0.2, roughness: 0.45, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 }), 0, CORN + 3.5, Z + DEP + 0.62);
    p.add(disc);
    const ring = mesh(new THREE.TorusGeometry(3.2, 0.24, 10, 64), blackSteel, 0, CORN + 3.5, Z + DEP + 0.66); p.add(ring);
    p.done();
  }
  { // back coping, service doors, downspouts, wall packs, lanterns on the antae
    const p = part(5, { gap: 0.12, dur: 0.7, label: "Coping, service doors and lighting" });
    p.as("growx", () => p.b(mat.steelDark).box(W + 2, 0.4, 1.4, 0, PAR + 0.2, -Z - 0.4));
    p.as("grow", () => p.b(mat.roll).box(12, 14, 0.3, X - 18, 7, -Z - 0.8).box(12, 14, 0.3, X - 36, 7, -Z - 0.8));
    p.b(mat.steelDark).box(4, 7.9, 0.25, X - 62, 3.95, -Z - 0.8);
    for (const x of [-X + 6, -X + 50, X - 6]) p.b(mat.steelDark).box(0.6, PAR - 1, 0.6, x, (PAR - 1) / 2, -Z - 1.1);
    for (const x of [-30, 0, 30]) p.b(mat.lamp).box(1.2, 0.7, 0.6, x, 16, -Z - 1.1);
    for (const x of [-20, 20]) p.unit(() => { p.b(blackSteel).box(0.9, 1.6, 0.6, x, 12.5, Z + 2.4); p.b(mat.lamp).box(0.6, 0.9, 0.62, x, 12.5, Z + 2.45); });
    p.done();
  }
  const seats = []; // chair positions, so staff can sit at them when the building opens
  { // furniture: open-office desk clusters, conference rooms, lounge, kitchen, private offices, plants
    const p = part(5, { from: "rise", gap: 0.06, dur: 0.5, label: "Furniture and fit-out" });
    const oak = M(0xa77b52, { roughness: 0.55 }), fabric = [M(0x2c3138, { roughness: 0.95 }), M(0x45505c, { roughness: 0.95 }), M(0x8a4a2a, { roughness: 0.95 })];
    const screen = M(0x0e0f11, { metalness: 0.4, roughness: 0.2, emissive: 0x2a3d55, emissiveIntensity: 0.35 }), pot = M(0x2a2c2f, { roughness: 0.6 });
    const rugs = [M(0x6d6458, { roughness: 1 }), M(0x3d4552, { roughness: 1 })], ICO = new THREE.IcosahedronGeometry(1, 1);
    const chair = (x, y, z, face, f = 0) => {
      p.b(fabric[f]).box(1.6, 0.35, 1.6, x, y + 1.55, z).box(1.6, 1.7, 0.25, x - Math.sin(face) * 0.8, y + 2.5, z - Math.cos(face) * 0.8, face);
      p.c(blackSteel).box(0.25, 1.4, 0.25, x, y + 0.7, z).box(1.8, 0.12, 1.8, x, y + 0.08, z);
      seats.push([x, y, z, face]);
    };
    const desk = (x, y, z, face) => { // 5-ft desk with a steel frame, monitor, and its chair
      p.b(oak).box(5, 0.14, 2.6, x, y + 2.45, z, face);
      p.b(blackSteel).box(0.15, 2.4, 2.3, x - Math.cos(face) * 2.3, y + 1.2, z + Math.sin(face) * 2.3, face).box(0.15, 2.4, 2.3, x + Math.cos(face) * 2.3, y + 1.2, z - Math.sin(face) * 2.3, face);
      p.b(screen).box(2, 1.2, 0.1, x - Math.sin(face) * 0.8, y + 3.4, z - Math.cos(face) * 0.8, face);
      chair(x + Math.sin(face) * 2.2, y, z + Math.cos(face) * 2.2, face + Math.PI, seats.length % 3 === 2 ? 2 : 0);
    };
    const cluster = (x, y, z) => p.unit(() => { for (const dx of [-2.6, 2.6]) { desk(x + dx, y, z - 1.4, Math.PI); desk(x + dx, y, z + 1.4, 0); } p.b(blackSteel).box(10.4, 1.4, 0.1, x, y + 3.2, z); });
    const plant = (x, y, z, s = 1) => p.unit(() => { p.c(pot).box(1.6 * s, 2 * s, 1.6 * s, x, y + s, z); p.b(mat.plant, ICO).box(1.6 * s, 2.4 * s, 1.6 * s, x, y + 3.2 * s, z); });
    const sofa = (x, y, z, face) => p.unit(() => { p.b(fabric[1]).box(7, 1.3, 2.8, x, y + 0.9, z, face).box(7, 1.6, 0.7, x - Math.sin(face) * 1.1, y + 2.1, z - Math.cos(face) * 1.1, face); });
    const table = (x, y, z, w, d, n) => p.unit(() => { // conference table with chairs both sides
      p.b(oak).box(w, 0.2, d, x, y + 2.5, z); p.b(blackSteel).box(0.4, 2.4, d - 1, x - w / 2 + 1.5, y + 1.2, z).box(0.4, 2.4, d - 1, x + w / 2 - 1.5, y + 1.2, z);
      for (let i = 0; i < n; i++) { const cx = x - w / 2 + (w / n) * (i + 0.5); chair(cx, y, z - d / 2 - 1, 0, 1); chair(cx, y, z + d / 2 + 1, Math.PI, 1); }
    });
    for (const y of [0.06, L2 + 0.55]) {
      for (const [x, z] of [[-31.5, -18], [-10.5, -18], [10.5, -18], [-31.5, -1.5], [-10.5, -1.5], [10.5, -1.5], [31.5, -1.5]]) cluster(x, y, z);
      table(-33, y, 16.5, 13, 4.6, 4);                                       // west conference room
      p.b(rugs[0]).box(24, 0.04, 12, -4, y + 0.03, 15);
      sofa(-10, y, 12.5, 0); sofa(-10, y, 20.5, Math.PI); p.b(oak).box(4.5, 1.2, 2.6, -10, y + 0.6, 16.5);
      for (const [x, z] of [[26, 11.5], [36, 11.5], [26, 21.5], [36, 21.5]]) p.unit(() => desk(x, y, z, Math.PI)); // private offices
      p.b(rugs[1]).box(9, 0.04, 6, 31, y + 0.03, 16.5);
      for (const [x, z] of [[-40, 8], [-22.5, 24], [14.5, 8], [40, 24], [-40, -25], [18, -25], [-20, -8.6]]) plant(x, y, z);
      p.b(oak).box(0.6, 7, 9, 15.6, y + 3.5, 16.5); // shelving against the partition
    }
    p.unit(() => { p.b(oak).box(12, 3.2, 3.4, 4, L2 + 0.55 + 1.6, 18); p.b(mat.white).box(12.4, 0.2, 3.8, 4, L2 + 0.55 + 3.3, 18); }); // upstairs kitchen island
    p.done();
  }
  { // interior finishes seen through the glass: partitions, ceiling lights, reception desk
    const p = part(5, { from: "rise", gap: 0.05, dur: 0.5, label: "Interior finishes and lighting" });
    const wallW = M(0xe8e3da, { roughness: 0.9 }), wood = M(0x9a7350, { roughness: 0.6 });
    for (const y of [0.3, L2 + 0.55]) {
      const h = (y < 1 ? L2 - 0.6 : ROOF - L2 - 1.6);
      p.b(wallW).box(W - 10, h, 0.4, 0, y + h / 2, 6).box(0.4, h, 20, -24, y + h / 2, 16).box(0.4, h, 20, 16, y + h / 2, 16);
      if (y < 1) for (let x = -X + 6; x < X - 4; x += 8) for (const z of [-18, -6, 14, 22]) p.b(mat.lamp).box(3.6, 0.1, 1.2, x, y + h + 0.05, z);
    }
    p.b(wood).box(10, 3.4, 2.6, 0, 1.9, 18); p.b(mat.white).box(10.4, 0.2, 3, 0, 3.7, 18);
    p.done();
    const q = part(5, { from: "rise", gap: 0.05, dur: 0.5, label: "Interior finishes and lighting", cut: true }); // top-floor ceiling lights
    for (let x = -X + 6; x < X - 4; x += 8) for (const z of [-18, -6, 14, 22]) q.b(mat.lamp).box(3.6, 0.1, 1.2, x, ROOF - 1.05, z);
    q.done();
  }
  { // the entry: black steel factory-grid glass behind the columns, bronze-handled doors. The crane brings the glass.
    const p = part(5, { crane: true, from: "pop", gap: 0.07, dur: 0.5, label: "Crane delivers glass; the steel entry goes in" });
    const x0 = -20.5, x1 = 20.5, n = 8, w = (x1 - x0) / n;
    for (const [y0, y1] of [[STY + 0.1, L2 - 0.1], [L2 + 2.1, CAP1 - 1.4]]) for (let i = 0; i < n; i++) p.unit(() => {
      const x = x0 + w * (i + 0.5);
      if (!(y0 < 2 && Math.abs(x) < w)) p.b(mat.glass).box(w, y1 - y0, 0.15, x, (y0 + y1) / 2, Z + 0.9);
      p.b(mat.mullion).box(0.32, y1 - y0, 0.5, x - w / 2, (y0 + y1) / 2, Z + 1.05);
      const rows = Math.round((y1 - y0) / 2.3);
      for (let j = 0; j <= rows; j++) p.b(mat.mullion).box(w, j % rows ? 0.16 : 0.32, 0.4, x, y0 + (j * (y1 - y0)) / rows, Z + 1.05);
      p.b(mat.mullion).box(0.16, y1 - y0, 0.4, x, (y0 + y1) / 2, Z + 1.05);
      if (i === n - 1) p.b(mat.mullion).box(0.32, y1 - y0, 0.5, x + w / 2, (y0 + y1) / 2, Z + 1.05);
    });
    p.unit(() => { // double doors
      for (const sx of [-1, 1]) { p.b(mat.glass).box(4.6, 9.2, 0.18, sx * 2.45, STY + 4.7, Z + 1.0); p.b(mat.mullion).box(4.6, 0.5, 0.3, sx * 2.45, STY + 0.35, Z + 1.05).box(0.4, 9.2, 0.3, sx * 4.6, STY + 4.7, Z + 1.05); p.c(bronze).rod([sx * 0.6, STY + 3, Z + 1.35], [sx * 0.6, STY + 7, Z + 1.35], 0.1); }
      p.b(mat.mullion).box(10, 0.4, 0.4, 0, STY + 9.4, Z + 1.05);
    });
    p.done();
  }

  /* ================= 07 site finishes & closeout ================= */
  { // paving swept across the lot, sidewalks, curbs
    const p = part(6, { from: "growx", gap: 0.5, dur: 2.4, label: "Paving the parking lot and sidewalks" });
    p.b(mat.asphalt).box(148, 0.16, 62, 0, -0.44, 72);
    p.b(mat.concreteLight).box(W + 14, 0.3, 9, 0, -0.4, Z + 5.5);
    p.as("growz", () => p.b(mat.concreteLight).box(10, 0.3, 22, -10, -0.42, Z + 12));
    p.b(mat.concrete).box(148, 0.5, 0.8, 0, -0.3, 41).box(148, 0.5, 0.8, 0, -0.3, 103);
    p.as("growz", () => p.b(mat.concrete).box(0.8, 0.5, 62, -74, -0.3, 72).box(0.8, 0.5, 62, 74, -0.3, 72));
    p.done();
  }
  { // sidewalk control joints every 5 ft, curb ramp, bollards, bench and bin, desert planting bed
    const p = part(6, { from: "pop", gap: 0.02, dur: 0.4, label: "Sidewalk details and site furnishings" });
    const joint = M(0x6b6e70, { roughness: 1 });
    for (let x = -X - 6; x <= X + 6; x += 5) p.b(joint).box(0.1, 0.02, 9, x, -0.245, Z + 5.5);
    p.b(joint).box(W + 14, 0.02, 0.1, 0, -0.245, Z + 5.5);
    const ramp = new THREE.Shape(); ramp.moveTo(0, 0); ramp.lineTo(4, 0); ramp.lineTo(0, 0.5); ramp.closePath();
    const rg = new THREE.ExtrudeGeometry(ramp, { depth: 6, bevelEnabled: false }); rg.translate(0, 0, -3);
    const rm = mesh(rg, mat.concreteLight, -10, -0.48, Z + 10.1); rm.rotation.y = -Math.PI / 2; p.add(rm);
    p.b(M(0xd8b13a, { roughness: 0.6 })).box(6, 0.03, 2, -10, -0.2, Z + 9.2); // truncated-dome warning strip
    for (const x of [-30, -26.5, 26.5, 30]) p.unit(() => { p.c(mat.steelDark).rod([x, -0.3, Z + 10.4], [x, 3.2, Z + 10.4], 0.32); p.b(mat.yellow).box(0.7, 0.25, 0.7, x, 3.25, Z + 10.4); });
    p.unit(() => { // bench
      p.b(mat.lumber).box(6, 0.18, 1.6, -36, 1.55, Z + 8.6).box(6, 1.1, 0.18, -36, 2.2, Z + 9.3);
      p.b(blackSteel).box(0.2, 1.7, 1.6, -38.6, 0.7, Z + 8.8).box(0.2, 1.7, 1.6, -33.4, 0.7, Z + 8.8);
    });
    p.unit(() => p.c(blackSteel).box(1.8, 3, 1.8, -31.5, 1.1, Z + 8.8));
    p.unit(() => { // accessible ramp up to the portico, with a black steel rail
      const rs = new THREE.Shape(); rs.moveTo(0, 0); rs.lineTo(13, 0); rs.lineTo(0, STY + 0.25); rs.closePath();
      const rmp = mesh(new THREE.ExtrudeGeometry(rs, { depth: 4, bevelEnabled: false }), marble, 23, -0.25, Z + 1.2); p.add(rmp);
      p.c(blackSteel).rod([23.4, STY + 3, Z + 5.4], [36, 2.8, Z + 5.4], 0.09);
      for (const x of [24, 30, 35.6]) p.c(blackSteel).rod([x, -0.25 + (STY + 0.25) * (1 - (x - 23) / 13), Z + 5.4], [x, (STY + 0.25) * (1 - (x - 23) / 13) + 2.75, Z + 5.4], 0.07);
    });
    for (const x of [-9, 9]) p.unit(() => { p.b(corten).box(3.4, 2.2, 3.4, x * 3.1, 0.85, Z + 12.4); }); // Corten planters
    p.as("growx", () => p.b(mat.soil).box(W + 14, 0.22, 3.6, 0, -0.38, Z + 11.8)); // decomposed-granite bed
    p.done();
  }
  { // striping, stall by stall
    const p = part(6, { from: "pop", gap: 0.03, dur: 0.35, label: "Striping" });
    for (const z0 of [43, 85]) for (let x = -66; x <= 66; x += 9.5) { if (Math.abs(x) < 6) continue; p.b(mat.stripe).box(0.35, 0.04, 16, x, -0.33, z0 + 8); }
    p.as("growx", () => p.b(mat.stripe).box(132, 0.04, 0.35, 0, -0.33, 59.5).box(132, 0.04, 0.35, 0, -0.33, 84.5));
    p.b(mat.concrete).box(10, 0.6, 3, 0, -0.25, 51).box(10, 0.6, 3, 0, -0.25, 93);
    p.done();
  }
  { // accessible stall with its access aisle and sign, wheel stops at every stall
    const p = part(6, { from: "pop", gap: 0.03, dur: 0.4, label: "Accessible parking and wheel stops" });
    const ada = document.createElement("canvas"); ada.width = ada.height = 256;
    const g = ada.getContext("2d");
    g.fillStyle = "#1f5fbf"; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = 16; g.lineCap = "round";
    g.beginPath(); g.arc(118, 52, 17, 0, 7); g.fill();
    g.beginPath(); g.moveTo(112, 80); g.lineTo(106, 150); g.lineTo(168, 150); g.lineTo(190, 205); g.stroke();
    g.beginPath(); g.moveTo(108, 112); g.lineTo(160, 112); g.stroke();
    g.beginPath(); g.arc(112, 172, 50, 0.9, 5.2); g.stroke();
    const at = new THREE.CanvasTexture(ada); at.colorSpace = THREE.SRGBColorSpace; at.anisotropy = maxAniso;
    const sym = mesh(new THREE.PlaneGeometry(5.5, 5.5), new THREE.MeshStandardMaterial({ map: at, roughness: 0.7 }), -13.75, -0.31, 53);
    sym.rotation.x = -Math.PI / 2; p.add(sym);
    const blue = M(0x1f5fbf, { roughness: 0.7 });
    for (let i = 0; i < 4; i++) p.b(blue).box(0.3, 0.03, 4.2, -8.1 + i * 0.85, -0.32, 46 + i * 0.01, 0.6); // access-aisle hatch
    p.unit(() => { p.c(mat.steelDark).rod([-13.75, -0.4, 42.2], [-13.75, 6.5, 42.2], 0.12); p.b(blue).box(1.6, 2, 0.08, -13.75, 5.6, 42.15); });
    const stop = M(0xc9cbcd, { roughness: 0.9 });
    for (const [z0, head] of [[43, 44.4], [85, 99.6]]) for (let x = -61.25; x <= 66; x += 9.5) { if (Math.abs(x) < 6) continue; p.b(stop).box(6, 0.45, 0.8, x, -0.2, head); }
    p.done();
  }
  { // light poles
    const p = part(6, { gap: 0.3, dur: 0.8, label: "Site lighting" });
    for (const [x, z] of [[-50, 72], [-17, 72], [17, 72], [50, 72]]) p.unit(() => {
      p.c(mat.steelDark).rod([x, -0.5, z], [x, 24, z], 0.3);
      p.b(mat.steelDark).box(5, 0.5, 1.2, x, 24, z);
      p.b(mat.lamp).box(1.6, 0.2, 1.4, x - 1.8, 23.7, z).box(1.6, 0.2, 1.4, x + 1.8, 23.7, z);
    });
    p.done();
  }
  { // trees and planting: desert willows / mesquite with forked trunks, agaves and boulders in the bed
    const p = part(6, { from: "pop", gap: 0.08, dur: 0.6, label: "Landscaping" });
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const lumpy = (rad) => { const g = new THREE.SphereGeometry(rad, 14, 10), a = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); const n = 1 + 0.16 * Math.sin(v.x * 2.3 + v.y * 1.7) * Math.cos(v.z * 2.1 - v.y); a.setXYZ(i, v.x * n, v.y * n * 0.78, v.z * n); }
      g.computeVertexNormals(); return g; };
    const BLOBS = [lumpy(1), lumpy(1)];
    const leaf = [M(0x3f5530, { roughness: 0.9 }), M(0x4a5f37, { roughness: 0.9 }), M(0x34482a, { roughness: 0.9 })];
    const bark = M(0x5a4636, { roughness: 0.95 });
    const tree = (x, z, s) => p.unit(() => {
      const top = [x, 4.2 * s, z];
      p.c(bark).rod([x, -0.5, z], top, 0.42 * s);
      const forks = 3 + (rnd() < 0.5 ? 1 : 0);
      for (let f = 0; f < forks; f++) {
        const a = (f / forks) * Math.PI * 2 + rnd(), d = (2.2 + rnd() * 1.6) * s, end = [x + Math.cos(a) * d, (8 + rnd() * 2.5) * s, z + Math.sin(a) * d];
        p.c(bark).rod(top, end, 0.24 * s);
        for (let k = 0; k < 2; k++) {
          const b = mesh(BLOBS[k], leaf[(f + k) % 3], end[0] + (rnd() - 0.5) * 2 * s, end[1] + (rnd() * 1.4 + 0.6) * s, end[2] + (rnd() - 0.5) * 2 * s);
          b.scale.setScalar((2.1 + rnd() * 1.1) * s); b.rotation.y = rnd() * 6; p.add(b);
        }
      }
      const c = mesh(BLOBS[0], leaf[1], x, 11.2 * s, z); c.scale.setScalar(2.6 * s); p.add(c);
    });
    [[-70, 110], [-35, 110], [0, 110], [35, 110], [70, 110], [0, 51], [0, 93], [-58, 36], [58, 36], [112, 46]].forEach(([x, z], i) => tree(x, z, i < 5 ? 1.05 : 0.9));
    const CONE = new THREE.ConeGeometry(0.5, 1, 5), ROCK = new THREE.DodecahedronGeometry(1, 0);
    const agave = M(0x6f8f86, { roughness: 0.7 }), rock = M(0x8a7f72, { roughness: 1 });
    for (let x = -X + 4; x < X + 4; x += 5.5) {
      if (Math.abs(x) < 25) continue;
      const z = Z + 11.8 + (rnd() - 0.5) * 1.2;
      if (rnd() < 0.72) p.unit(() => { for (let k = 0; k < 9; k++) { const a = k * 0.7 + rnd(), l = 1.6 + rnd() * 0.8, up = 0.9 + rnd() * 0.9; p.b(agave, CONE).rod([x, -0.25, z], [x + Math.cos(a) * l, up + 0.2, z + Math.sin(a) * l], 0.24); } });
      else p.unit(() => p.b(rock, ROCK).box(1.6 + rnd(), 0.9 + rnd() * 0.5, 1.3 + rnd(), x, 0.05, z, rnd() * 3));
    }
    p.done();
  }
  { // cars arrive
    const p = part(6, { from: "slide", off: [0, 0, 60], gap: 0.35, dur: 1.6, label: "Open for business" });
    const spots = [[-61.25, 51, 0], [-42.25, 51, 3], [-23.25, 51, 2], [19.75, 51, 1], [38.75, 51, 4], [-51.75, 93, 5], [-13.75, 93, 6], [29.25, 93, 0], [57.75, 93, 2]];
    spots.forEach(([x, z, c], i) => {
      const car = makeCar(["sedan", "suv", "pickup"][i % 3], CAR[c]);
      car.position.set(x, -0.45, z); car.rotation.y = (z < 70 ? Math.PI : 0) + (((i * 37) % 7) - 3) * 0.008;
      p.add(car, { keepShadow: true });
    });
    p.done();
  }
  const glowLight = new THREE.PointLight(0xffd6a0, 0, 60, 1.6);
  glowLight.position.set(0, 13, Z + 5);
  scene.add(glowLight);

  /* ================= the crew ================= */
  const crew = [];
  const PG = {
    leg: new THREE.CapsuleGeometry(0.23, 2.45, 4, 10), torso: new RoundedBoxGeometry(1.3, 2.2, 0.78, 3, 0.3),
    arm: new THREE.CapsuleGeometry(0.17, 1.72, 4, 8), head: new THREE.SphereGeometry(0.42, 16, 12),
    hat: new THREE.SphereGeometry(0.52, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), brim: new THREE.CylinderGeometry(0.66, 0.66, 0.08, 14),
    stripe: new RoundedBoxGeometry(1.36, 0.16, 0.84, 2, 0.06), boot: new RoundedBoxGeometry(0.5, 0.38, 0.86, 2, 0.12),
  };
  const PM = {
    vest: [M(0xc9e33a, { roughness: 0.6, emissive: 0xc9e33a, emissiveIntensity: 0.35 }), M(0xf47b20, { roughness: 0.6, emissive: 0xf47b20, emissiveIntensity: 0.3 })],
    shirt: M(0x3a4552), pants: [M(0x2c3440), M(0x4a4035), M(0x34495e)], boot: M(0x3b2a1e),
    skin: [M(0x8d5a3b), M(0xc68b59), M(0xe0ac84), M(0x5d3a24)],
    hat: [M(0xf4f4f2, { roughness: 0.35 }), M(0xf2c230, { roughness: 0.35 }), M(0xf47b20, { roughness: 0.35 }), M(0x2f6bff, { roughness: 0.35 })],
    reflect: M(0xdfe3e6, { metalness: 0.6, roughness: 0.3 }),
    suit: M(0x2b2f34), shirtW: M(0xe8eaec),
  };
  let pid = 0;
  const person = ({ vest = pid % 2, hat = pid % 3, skin = pid % 4, pants = pid % 3, noVest = false, top = null } = {}) => {
    pid++;
    const P = { root: new THREE.Group() };
    // only the torso and legs cast shadows: enough to ground them, far cheaper than every limb
    const add = (parent, geo, m, x, y, z, cast = false) => { const o = mesh(geo, m, x, y, z); o.castShadow = cast; parent.add(o); return o; };
    const leg = (x) => { const g = new THREE.Group(); g.position.set(x, 3, 0); add(g, PG.leg, PM.pants[pants], 0, -1.45, 0, true); add(g, PG.boot, PM.boot, 0, -2.85, 0.12); P.root.add(g); return g; };
    P.legL = leg(-0.33); P.legR = leg(0.33);
    P.body = new THREE.Group(); P.body.position.y = 3; P.root.add(P.body);
    add(P.body, PG.torso, top || (noVest ? PM.shirtW : PM.vest[vest]), 0, 1.1, 0, true);
    if (!noVest) { add(P.body, PG.stripe, PM.reflect, 0, 0.75, 0); add(P.body, PG.stripe, PM.reflect, 0, 1.45, 0); }
    add(P.body, PG.head, PM.skin[skin], 0, 2.68, 0);
    if (!noVest) { add(P.body, PG.hat, PM.hat[hat], 0, 2.82, 0); add(P.body, PG.brim, PM.hat[hat], 0, 2.84, 0.08); }
    const arm = (x) => { const g = new THREE.Group(); g.position.set(x, 2.05, 0); add(g, PG.arm, noVest ? PM.suit : PM.shirt, 0, -0.95, 0); add(g, PG.head, PM.skin[skin], 0, -2.0, 0).scale.setScalar(0.42); P.body.add(g); return g; };
    P.armL = arm(-0.86); P.armR = arm(0.86);
    return P;
  };
  const worker = (p, pos, face, act, o = {}) => {
    const P = person(o.look);
    P.root.position.set(pos[0], pos[1], pos[2]);
    P.root.rotation.y = face;
    P.root.scale.setScalar(1.25); // a touch larger than life so they read from the camera
    if (o.prop) { o.prop.castShadow = false; P.body.add(o.prop); }
    p.add(P.root, { keepShadow: true });
    crew.push({ P, act, part: p.g, a: [pos[0], pos[2]], b: o.walk, base: pos[1], phase: Math.random() * 10, speed: o.speed || 2.6, prop: o.prop });
    return P;
  };
  const FL1 = 0.02, FL2 = L2 + 0.55, RF = ROOF + 0.52;
  const box = (w, h, d, m, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
  const crewPart = (stage, until, label) => part(stage, { until, at: 0, from: "rise", dur: 0.8, label });
  { const p = crewPart(0, 2);
    worker(p, [-X - 9, -0.4, Z + 10], 2.4, "look");
    p.c(mat.steelDark).rod([-X - 7.5, -0.5, Z + 8.5], [-X - 7.6, 4.6, Z + 8.6], 0.08).rod([-X - 8.4, -0.5, Z + 9.2], [-X - 7.6, 4.6, Z + 8.6], 0.08).rod([-X - 6.9, -0.5, Z + 9.4], [-X - 7.6, 4.6, Z + 8.6], 0.08);
    p.b(mat.yellow).box(0.8, 0.7, 0.8, -X - 7.6, 5, Z + 8.6);
    worker(p, [-33.4, -0.4, 52], Math.PI / 2, "shovel");
    worker(p, [-33.4, -0.4, 60], Math.PI / 2, "shovel");
    worker(p, [-18, -0.4, 50], 0, "walk", { walk: [-18, 92], speed: 3 });
    p.done(); }
  { const p = crewPart(1, 2);
    worker(p, [-22, 0, -8], 0.4, "bend"); worker(p, [-6, 0, 10], 2.6, "bend"); worker(p, [14, 0, -4], -1.2, "bend"); worker(p, [30, 0, 12], 3.6, "bend");
    worker(p, [-X - 3, -0.4, -20], 0, "walk", { walk: [-X - 3, 20] });
    p.done(); }
  { const p = crewPart(2, 4);
    worker(p, [-21 + 1.6, FL1, -9], -Math.PI / 2, "overhead"); worker(p, [0 + 1.6, FL1, 9], -Math.PI / 2, "overhead"); worker(p, [21 - 1.6, FL1, -9], Math.PI / 2, "overhead");
    worker(p, [-30, FL2, -4], 0, "walk", { walk: [10, -4] }); worker(p, [12, FL2, 14], 0, "walk", { walk: [-24, 14], speed: 2.2 }); worker(p, [30, FL2, -16], 0.6, "hammer");
    p.done(); }
  { const p = crewPart(3, 4);
    worker(p, [-30, RF, 14], 0.3, "bend"); worker(p, [-20, RF, 18], -0.5, "bend"); worker(p, [10, RF, -14], 0, "walk", { walk: [10, 14], speed: 2 }); worker(p, [-8, RF, -8], Math.PI / 2, "hammer");
    p.done(); }
  { const p = crewPart(4, 6);
    worker(p, [-10, FL2, -1], 0.3, "overhead"); worker(p, [10, FL2, -15], -0.4, "overhead"); worker(p, [-31, FL1, 4], 1.2, "overhead");
    worker(p, [-30, FL1, -Z + 5.2], Math.PI, "hammer"); worker(p, [26, FL1, -12], 0, "walk", { walk: [26, 20] });
    worker(p, [-36, FL2, 18], 0, "walk", { walk: [20, 18], speed: 2.2, prop: box(0.5, 0.5, 9, mat.pipe, 0.8, 1.5, 0.6) });
    p.done(); }
  { const p = crewPart(5, 6);
    worker(p, [-30, -0.4, Z + 4.5], 0, "carry", { walk: [-20, Z + 4.5], speed: 1.6, prop: box(6, 4, 0.12, mat.glass, -1.1, 1.0, 0.9) });
    worker(p, [8, FL1, 12], 2.4, "hammer"); worker(p, [-24, FL2, 6], 0, "walk", { walk: [24, 6], speed: 2 }); worker(p, [20, FL2, -10], -0.7, "overhead");
    p.done(); }
  { const p = part(6, { from: "rise", dur: 0.8, label: "Final walkthrough with the owners" }); // after the site work
    worker(p, [-4, -0.2, Z + 12.6], Math.PI, "point");
    worker(p, [-1, -0.2, Z + 13.6], Math.PI + 0.3, "look", { look: { noVest: true, skin: 2, pants: 0 } });
    worker(p, [1.6, -0.2, Z + 13.3], Math.PI - 0.2, "look", { look: { noVest: true, skin: 0, pants: 2 } });
    p.done(); }

  { // the office at work: staff at desks and walking between rooms on both floors
    const p = part(6, { at: 0, from: "rise", dur: 0.6 });
    const tops = [M(0xe8eaec), M(0x6f8fb3), M(0x2b2f34), M(0x9a6b4f), M(0xc9cdd2)];
    seats.forEach(([x, y, z, face], i) => { if (i % (small ? 9 : 4) === 1) worker(p, [x, y, z], face, "sit", { look: { noVest: true, top: tops[i % 5], skin: i % 4, pants: i % 3 } }); });
    for (const [y, a, b] of [[0.06, [-20, 4.2], [14, 4.2]], [L2 + 0.55, [-38, 4.2], [20, 4.2]], [L2 + 0.55, [0, -24], [0, -9.5]], [0.06, [-38, -9], [-24, -9]]])
      worker(p, [a[0], y, a[1]], 0, "walk", { walk: b, speed: 2.2, look: { noVest: true, top: tops[(a[0] & 3) + 1], skin: 1 } });
    p.done();
  }
  { // crews working outside once the building is open: unloading at the dock, a spotter guiding the truck
    const p = part(6, { at: 0, from: "rise", dur: 0.6 });
    worker(p, [-24, -0.4, -48], -0.6, "point");
    worker(p, [8, -0.4, -33], 0, "carry", { walk: [8, -46], speed: 1.8, prop: box(2.4, 2, 2.4, M(0xb08a5c), 0, 1.5, 1.4) });
    worker(p, [30, -0.4, -33], 0, "walk", { walk: [30, -48], speed: 2.4 });
    p.done();
  }

  /* ---------- moving vehicles: street traffic always, plus each step's trucks ---------- */
  const movers = [];
  const route = (pts) => { const st = [0]; for (let i = 1; i < pts.length; i++) st.push(st[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, st, L: st.at(-1) }; };
  const along = (R, s, out) => {
    s = Math.max(0, Math.min(R.L, s)); let i = 1;
    while (i < R.pts.length - 1 && R.st[i] < s) i++;
    const a = R.pts[i - 1], b = R.pts[i], l = R.st[i] - R.st[i - 1] || 1, k = (s - R.st[i - 1]) / l;
    out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; return out;
  };
  // obj drives along pts at v ft/s; "loop" restarts at the end, "shuttle" goes back and forth (reversing);
  // stops: [[x, z, seconds]] pauses at the route point nearest (x, z); trailer: a towed group following behind
  const drive = (part, obj, pts, v, { mode = "loop", stops = [], trailer = null, back = 26, s0 = 0, y = -0.45, endWait = 3 } = {}) => {
    const R = route(pts);
    const stopS = stops.map(([x, z, sec]) => { let best = 0, bd = 1e9; for (let s = 0; s <= R.L; s += 1) { const q = along(R, s, [0, 0]), d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = s; } } return [best, sec]; });
    const wrap = new THREE.Group(); wrap.add(obj); if (trailer) wrap.add(trailer);
    if (part) part.add(wrap, { keepShadow: true, mode: "rise" }); else scene.add(wrap);
    { // start on the route, never at the middle of the site
      const S = s0 % R.L, at = along(R, S, [0, 0]), to = along(R, S + 2, [0, 0]), from = along(R, S - back, [0, 0]);
      obj.position.set(at[0], y, at[1]); obj.rotation.y = Math.atan2(to[0] - at[0], to[1] - at[1]);
      if (trailer) { trailer.position.set(at[0], y, at[1]); trailer.rotation.y = Math.atan2(at[0] - from[0], at[1] - from[1]); }
    }
    movers.push({ obj, trailer, R, v, mode, stopS, back, s: s0 % R.L, dir: 1, wait: 0, y, endWait, wrap, g: part ? part.g : null, h: null, th: null });
  };
  const P0 = [0, 0], P1 = [0, 0], P2 = [0, 0];
  const turnTo = (o, a, k) => { if (o.userData.h == null) o.userData.h = a; o.userData.h += Math.atan2(Math.sin(a - o.userData.h), Math.cos(a - o.userData.h)) * k; o.rotation.y = o.userData.h; };
  // feet that vehicle o is in front of m, if both are in one lane heading the same way (0 = not in front)
  const aheadOf = (m, o) => {
    const h = m.obj.rotation.y, dx = o.obj.position.x - m.obj.position.x, dz = o.obj.position.z - m.obj.position.z;
    return Math.abs(dx * Math.cos(h) - dz * Math.sin(h)) < 6 && Math.cos(o.obj.rotation.y - h) > 0.7 ? Math.max(0, dx * Math.sin(h) + dz * Math.cos(h)) : 0;
  };
  function moversTick(dt) {
    for (const m of movers) {
      if (m.g && !m.g.visible) continue;
      if (m.wait > 0) m.wait -= dt;
      else {
        let go = m.dir;
        if (m.mode === "loop") { const mi = movers.indexOf(m); movers.forEach((o, oi) => {
          if (o === m || o.mode !== "loop" || (o.g && !o.g.visible)) return;
          const a = aheadOf(m, o);
          if (a > 0 && !(aheadOf(o, m) > 0 && mi < oi)) go = Math.min(go, Math.max(0, (a - (o.trailer ? 54 : 14) - 26) / 40)); // side by side: the first one goes
        }); }
        const prev = m.s; m.s += m.v * dt * go;
        for (const [ss, sec] of m.stopS) if ((prev - ss) * (m.s - ss) < 0 || (prev !== ss && m.s === ss)) { m.s = ss; m.wait = sec; break; }
        if (m.s > m.R.L) { if (m.mode === "loop") m.s -= m.R.L; else { m.s = m.R.L; m.dir = -1; m.wait = m.endWait; } }
        if (m.s < 0) { m.s = 0; m.dir = 1; m.wait = m.endWait; }
      }
      along(m.R, m.s, P0); along(m.R, m.s - 2, P1); along(m.R, m.s + 2, P2);
      m.obj.position.set(P0[0], m.y, P0[1]);
      turnTo(m.obj, Math.atan2(P2[0] - P1[0], P2[1] - P1[1]), Math.min(1, dt * 5));
      if (m.trailer) {
        const hx = P0[0] - Math.sin(m.obj.rotation.y) * 1.5, hz = P0[1] - Math.cos(m.obj.rotation.y) * 1.5;
        along(m.R, m.s - m.back, P1);
        m.trailer.position.set(hx, m.y, hz);
        turnTo(m.trailer, Math.atan2(hx - P1[0], hz - P1[1]), Math.min(1, dt * 4));
      }
      m.wrap.visible = Math.hypot(P0[0], P0[1]) < 1150;
    }
  }
  const ROAD = { e: 124, w: 132 };
  { // the street out front, always busy
    const road = mesh(new THREE.BoxGeometry(3200, 0.16, 26), mat.asphalt, 0, -0.5, 128); road.receiveShadow = true; scene.add(road);
    const dash = new Batch(M(0xe9c34a, { roughness: 0.7 }), UNIT, { slot: () => 0, mode: "drop", dur: 0 });
    for (let x = -1590; x < 1590; x += 20) dash.box(10, 0.04, 0.45, x, -0.41, 128);
    const edge = new Batch(mat.stripe, UNIT, { slot: () => 0, mode: "drop", dur: 0 });
    edge.box(3200, 0.04, 0.4, 0, -0.41, 116.6).box(3200, 0.04, 0.4, 0, -0.41, 139.4);
    for (const b of [dash, edge]) { const im = new THREE.InstancedMesh(UNIT, b.m, b.list.length); b.list.forEach((mm, i) => im.setMatrixAt(i, mm)); im.computeBoundingSphere(); im.receiveShadow = true; scene.add(im); }
    const semi = makeSemi("van");
    drive(null, semi.g, [[-1400, ROAD.e], [1400, ROAD.e]], 40, { trailer: semi.tr, s0: 900 });
    drive(null, makeCar("sedan", CAR[3]), [[-1400, ROAD.e], [1400, ROAD.e]], 52, { s0: 300 });
    drive(null, makeCar("suv", CAR[1]), [[1400, ROAD.w], [-1400, ROAD.w]], 46, { s0: 1500 });
    drive(null, makeCar("pickup", VM.white), [[1400, ROAD.w], [-1400, ROAD.w]], 42, { s0: 200 });
    drive(null, makeCar("sedan", CAR[6]), [[1400, ROAD.w], [-1400, ROAD.w]], 50, { s0: 2400 });
  }
  { // 01-02: dump truck hauling spoil away from the excavator
    const p = part(0, { until: 2, at: 0, dur: 0.5 });
    drive(p, makeDump(), [[-700, ROAD.e], [-62, ROAD.e], [-51, 119], [-47, 109], [-51, 100], [-62, 96], [-76, 97], [-90, 106], [-102, 121], [-118, ROAD.w], [-700, ROAD.w]], 30, { stops: [[-66, 96, 7]], s0: 560 });
    p.done();
  }
  let drum = null;
  { // 02: ready-mix truck at the slab, drum turning
    const p = part(1, { until: 2, at: 0, from: "rise", dur: 0.6 });
    const mx = new THREE.Group();
    truckCab(mx, VM.white, false);
    mx.add(mesh(new THREE.BoxGeometry(3, 1.2, 24), mat.steelDark, 0, 2.2, 0));
    drum = mesh(new THREE.LatheGeometry([[0.4, 0], [3.6, 2], [4.3, 6], [3.8, 11], [1.6, 14], [0.4, 14.2]].map(([a, b]) => new THREE.Vector2(a, b)), 28), M(0xe6e8ea, { metalness: 0.4, roughness: 0.4 }));
    drum.rotation.x = -Math.PI / 2 + 0.25; drum.position.set(0, 7.2, 2.2); mx.add(drum);
    { const c = mesh(new THREE.BoxGeometry(1.2, 0.3, 6), mat.steelDark, 0, 4.6, -14.5); c.rotation.x = -0.45; mx.add(c); } // chute
    for (const x of [-1.7, 1.7]) mx.add(mesh(new THREE.BoxGeometry(0.4, 5.5, 0.6), VM.white, x, 5.4, -10.2));
    wheelsAt(mx, 8.1, [9, -5, -9], true);
    { const t = mesh(new THREE.CylinderGeometry(1.1, 1.1, 6, 20), VM.chrome, 0, 5.0, 1.4); t.rotation.z = Math.PI / 2; mx.add(t); } // water tank
    for (const s of [-1, 1]) mx.add(mesh(new RoundedBoxGeometry(1.2, 0.15, 9, 2, 0.05), VM.trim, s * 3.5, 3.75, -7));
    mx.remove(drum); mergeByMat(mx); mx.add(drum); drum.castShadow = true;
    mx.position.set(-56, -0.45, 10); mx.rotation.y = Math.PI / 2;
    p.add(mx, { keepShadow: true });
    p.done();
  }
  { // 03-06: steel and materials arriving on a flatbed, dropped beside the crane
    const p = part(2, { until: 6, at: 0, dur: 0.5 });
    const fb = makeSemi("flat");
    drive(p, fb.g, [[-700, ROAD.e], [-100, ROAD.e], [-100, -74], [100, -74], [100, ROAD.w], [700, ROAD.w]], 30, { trailer: fb.tr, stops: [[22, -74, 9]], s0: 520 });
    p.done();
  }
  { // 07: the building at work: a WGC trailer at the dock, a forklift unloading, company pickups moving in the lot
    const p = part(6, { at: 0, dur: 0.5 });
    const semi = makeSemi("van");
    drive(p, semi.g, [[-700, ROAD.e], [82, ROAD.e], [84, 100], [84, -48], [70, -62], [-84, -62], [-84, 100], [-82, ROAD.w], [-700, ROAD.w]], 26, { trailer: semi.tr, stops: [[-14, -62, 12]], s0: 640 });
    drive(p, makeForklift(), [[15, -31.5], [15, -40], [14, -51]], 6, { mode: "shuttle", endWait: 3 });
    drive(p, makeCar("pickup", VM.orange), [[-66, 66], [66, 66], [66, 78], [-66, 78], [-66, 66]], 14, { s0: 40 });
    drive(p, makeCar("pickup", VM.white), [[-66, 66], [66, 66], [66, 78], [-66, 78], [-66, 66]], 14, { s0: 190 });
    p.done();
  }
  { // service drives and the truck court behind the building, paved at closeout
    const p = part(6, { from: "growz", gap: 0.4, dur: 1.6, label: "Paving the service drives and truck court" });
    p.b(mat.asphalt).box(14, 0.16, 172, 83, -0.46, 30).box(14, 0.16, 172, -83, -0.46, 30);
    p.as("growx", () => p.b(mat.asphalt).box(180, 0.16, 30, 0, -0.45, -56));
    p.done();
  }

  /* ---------- the fabrication shop behind the building ----------
     Closed up it is a metal building with the company name on it; with view.place "shop" the shell lifts away and the
     floor comes in piece by piece (view.grow). Built around SX, then turned to face the site and set at SHOP:
     machining along the west wall, routing and plasma cutting in front, cabinetry in the middle,
     steel storage, press brake and welding along the south wall, a bridge crane over all of it. */
  let shopTick = null;
  const SX = 140; // where the trade-by-trade room stands; the shop is drawn around it too, then moved
  const SHOP = { x: -8, z: -128 };
  {
    const p = part(0, { at: 0, from: "grow", gap: 0.007, dur: 0.55, place: "shop" });
    const x = (v) => SX + v, HX = 36, HZ = 22, WH = 15;
    const wall = M(0x59636d, { metalness: 0.45, roughness: 0.5 }), rib = M(0x6c7782, { metalness: 0.5, roughness: 0.45 });
    const body = M(0xe4e7ea, { metalness: 0.2, roughness: 0.4 }), dark = M(0x2a2f35, { metalness: 0.5, roughness: 0.45 }), ply = M(0xd8b182, { roughness: 0.75 }), oak = M(0xa8703f, { roughness: 0.6 });
    const epoxy = M(0x9aa0a5, { roughness: 0.35, metalness: 0.05 }), curtain = M(0xf47b20, { transparent: true, opacity: 0.45, side: THREE.DoubleSide, roughness: 0.3 });
    // floor, drive apron, walls (low on the camera's side), frame
    p.b(mat.concrete).box(HX * 2 + 2, 0.6, HZ * 2 + 2, SX, -0.35, 0);
    p.b(epoxy).box(HX * 2 - 1, 0.06, HZ * 2 - 1, SX, 0, 0);
    p.b(wall).box(0.5, WH, HZ * 2 + 0.5, x(-HX), WH / 2, 0).box(HX * 2 + 0.5, WH, 0.5, SX, WH / 2, HZ);
    p.b(wall).box(0.5, 2.6, 14, x(HX), 1.3, 15).box(0.5, 2.6, 14, x(HX), 1.3, -15).box(HX * 2 + 0.5, 2.6, 0.5, SX, 1.3, -HZ);
    for (let v = -HZ + 1.5; v < HZ; v += 2.2) p.b(rib).box(0.3, WH, 0.35, x(-HX + 0.35), WH / 2, v);
    for (let v = -HX + 1.5; v < HX; v += 2.2) p.b(rib).box(0.35, WH, 0.3, x(v), WH / 2, HZ - 0.35);
    p.b(dark).box(0.7, 0.5, HZ * 2 + 1, x(-HX), WH + 0.2, 0).box(HX * 2 + 1, 0.5, 0.7, SX, WH + 0.2, HZ).box(HX * 2 + 1, 0.25, 0.8, SX, 2.7, -HZ);
    for (const v of [-35, -17.5, 0, 17.5, 35]) for (const z of [-21.3, 21.3]) p.b(mat.steelDark).box(0.7, 16.2, 0.9, x(v), 8.1, z).box(1.5, 0.15, 1.7, x(v), 0.1, z);
    p.b(mat.yellow).box(HX * 2, 0.7, 0.45, SX, 16.4, -21.3).box(HX * 2, 0.7, 0.45, SX, 16.4, 21.3); // crane runways
    for (const z of [-3.6, 2]) p.b(mat.yellow).box(66, 0.03, 0.3, x(1), 0.05, z); // walkway lines
    for (const [a, z] of [[-24, 4], [0, 4], [24, 4]]) p.b(mat.lamp).box(5, 0.35, 0.5, x(a), 13.4, HZ - 0.8);
    { const t = logoTex(256, "#f1f2f3", true), w = 22, h = w * t.image.height / t.image.width; // company name on the far wall
      p.b(dark).box(w + 0.8, h + 0.8, 0.3, x(9), 10.3, HZ - 0.65);
      const s = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), x(9), 10.3, HZ - 0.84); s.rotation.y = Math.PI; p.add(s); }

    // machining centres: enclosed mills with a window, a control panel on an arm and a status light
    const mill = (z) => {
      const g = new THREE.Group();
      g.add(mesh(new RoundedBoxGeometry(8, 8.6, 10, 3, 0.35), body, 0, 4.4, 0), mesh(new THREE.BoxGeometry(8.1, 1, 10.1), dark, 0, 0.6, 0), mesh(new THREE.BoxGeometry(5, 3, 5), body, -1.2, 9.8, 0),
        mesh(new THREE.BoxGeometry(0.2, 3.9, 5.4), mat.cabGlass, 4, 5.4, -0.8), mesh(new THREE.BoxGeometry(0.3, 0.35, 5.8), mat.orange, 4.02, 7.6, -0.8), mesh(new THREE.BoxGeometry(0.35, 3, 0.25), mat.steelDark, 4.15, 5.2, 2.1),
        mesh(new THREE.BoxGeometry(1.6, 0.25, 0.25), mat.steelDark, 4.6, 6.6, 4), mesh(new RoundedBoxGeometry(0.5, 2.6, 2, 2, 0.12), dark, 5.5, 5.8, 4), mesh(new THREE.BoxGeometry(0.06, 1.1, 1.4), new THREE.MeshStandardMaterial({ color: 0x7fb7e6, emissive: 0x4f9fe0, emissiveIntensity: 0.9 }), 5.78, 6.3, 4),
        mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.2, 12), new THREE.MeshStandardMaterial({ color: 0x5fd38d, emissive: 0x3fc777, emissiveIntensity: 1 }), 2.6, 9.4, 4));
      mergeByMat(g); g.position.set(x(-30), 0.05, z); p.add(g);
    };
    mill(-14); mill(-1);
    { // lathe
      const g = new THREE.Group();
      g.add(mesh(new RoundedBoxGeometry(4.4, 3, 12, 2, 0.2), dark, 0, 1.5, 0), mesh(new RoundedBoxGeometry(4.2, 3.6, 4, 2, 0.25), body, 0, 4.6, -4), mesh(new THREE.BoxGeometry(3, 1.6, 2), body, 0, 3.9, 4.4), mesh(new THREE.BoxGeometry(3.2, 0.5, 8), mat.steel, 0, 3.2, 1));
      const c = mesh(new THREE.CylinderGeometry(0.5, 0.5, 6, 20), VM.chrome, 0, 4.7, 1); c.rotation.x = Math.PI / 2; const ch = mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.9, 24), mat.steel, 0, 4.7, -1.6); ch.rotation.x = Math.PI / 2;
      g.add(c, ch); mergeByMat(g); g.position.set(x(-30), 0.05, 13); p.add(g);
    }

    // two flat cutting tables with a travelling gantry: router (wood) and plasma (steel)
    const table = (cx, cz, w, d, top) => {
      p.b(dark).box(w, 1.6, d, x(cx), 1.4, cz).box(0.5, 0.5, d + 0.4, x(cx - w / 2), 2.5, cz).box(0.5, 0.5, d + 0.4, x(cx + w / 2), 2.5, cz);
      for (const s of [-1, 1]) p.b(mat.steel).box(w + 1, 0.35, 0.4, x(cx), 2.6, cz + s * (d / 2 + 0.4));
      const sheet = mesh(new THREE.PlaneGeometry(w - 1.4, d - 0.8), top, x(cx), 2.32, cz); sheet.rotation.x = -Math.PI / 2; p.add(sheet);
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(1.1, 1.5, d + 2), mat.orange, 0, 5, 0), mesh(new THREE.BoxGeometry(1.3, 3.2, 0.5), dark, 0, 3.8, -d / 2 - 0.8), mesh(new THREE.BoxGeometry(1.3, 3.2, 0.5), dark, 0, 3.8, d / 2 + 0.8));
      mergeByMat(g);
      const head = new THREE.Group(); head.add(mesh(new RoundedBoxGeometry(1.4, 2.4, 1.5, 2, 0.15), body, 1, 4.9, 0), mesh(new THREE.CylinderGeometry(0.16, 0.1, 1.3, 10), mat.steel, 1, 3.1, 0)); g.add(head);
      g.position.set(x(cx), 0, cz); p.add(g);
      return { g, head, cx, cz, w: w / 2 - 2.4, d: d / 2 - 1.2 };
    };
    const cutTex = (bg, line, draw) => { const t = tex(1024, 512, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = line; g.lineWidth = 7; draw(g); }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
    const router = table(-9, -12, 18, 9, M(0xffffff, { roughness: 0.75, map: cutTex("#d9b586", "#6d4a27", (g) => { // cabinet sides, an arched door, millwork
      g.strokeRect(40, 40, 230, 190); g.strokeRect(40, 270, 230, 200); g.strokeRect(310, 40, 150, 430);
      for (const a of [510, 690]) { g.beginPath(); g.moveTo(a, 470); g.lineTo(a, 160); g.arc(a + 70, 160, 70, Math.PI, 0); g.lineTo(a + 140, 470); g.closePath(); g.stroke(); }
      for (let i = 0; i < 4; i++) g.strokeRect(870, 40 + i * 110, 115, 85); }) }));
    const plasma = table(14, -12, 16, 9, M(0xffffff, { roughness: 0.5, metalness: 0.35, map: cutTex("#79828b", "#15181b", (g) => { // base plates and gussets
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const a = 50 + i * 150, b = 50 + j * 220; g.strokeRect(a, b, 120, 180); for (const [u, v] of [[25, 30], [95, 30], [25, 150], [95, 150]]) { g.beginPath(); g.arc(a + u, b + v, 9, 0, 7); g.stroke(); } }
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(690, 50 + i * 145); g.lineTo(940, 50 + i * 145); g.lineTo(690, 170 + i * 145); g.closePath(); g.stroke(); } }) }));

    // cabinetry: benches, cabinet boxes being put together, finished run with doors, sheet stock
    for (const cx of [-13, 1]) {
      p.b(ply).box(9, 0.35, 4, x(cx), 3.2, 8);
      for (const a of [-4, 4]) for (const b of [-1.6, 1.6]) p.b(mat.steelDark).box(0.3, 3, 0.3, x(cx + a), 1.5, 8 + b);
      p.b(ply).box(8, 0.2, 3.2, x(cx), 0.9, 8);
    }
    const cab = (cx, y, cz, w = 3, h = 3, d = 2.2, fin = false) => { // open box, or finished with a door and pull
      const m = fin ? oak : ply;
      p.b(m).box(w, 0.14, d, x(cx), y + 0.07, cz).box(w, 0.14, d, x(cx), y + h, cz).box(0.14, h, d, x(cx - w / 2), y + h / 2, cz).box(0.14, h, d, x(cx + w / 2), y + h / 2, cz).box(w, h, 0.1, x(cx), y + h / 2, cz + d / 2).box(w, 0.1, d - 0.2, x(cx), y + h / 2, cz);
      if (fin) { p.b(m).box(w - 0.2, h - 0.2, 0.14, x(cx), y + h / 2, cz - d / 2); p.b(ply).box(w - 1, h - 1, 0.06, x(cx), y + h / 2, cz - d / 2 - 0.08); p.b(dark).box(0.1, 0.8, 0.15, x(cx + w / 2 - 0.4), y + h / 2, cz - d / 2 - 0.15); }
    };
    cab(-15, 3.4, 8); cab(-11, 3.4, 8, 3.4, 2.4); cab(0, 3.4, 8, 3, 3);
    for (let i = 0; i < 4; i++) cab(9.6 + i * 3.1, 0.1, 5.6, 3, 4.2, 2.6, true);
    for (let i = 0; i < 9; i++) p.b(i % 3 ? ply : oak).box(8.5, 0.16, 4.2, x(-22 + (i % 2) * 0.2), 0.7 + i * 0.18, 7.8);
    p.b(mat.lumber).box(8.6, 0.5, 0.5, x(-22), 0.3, 6.4).box(8.6, 0.5, 0.5, x(-22), 0.3, 9.2);

    // steel storage rack along the south wall: tube, pipe and beams
    for (const a of [-25, -18, -11]) { p.b(mat.steelDark).box(0.6, 11, 0.6, x(a), 5.5, 20.4); for (const y of [1.6, 4.4, 7.2, 10]) p.b(mat.orange).box(0.4, 0.4, 3.6, x(a), y, 18.8); }
    for (let i = 0; i < 6; i++) p.c(mat.steel).rod([x(-27.5), 2.1, 17.5 + i * 0.55], [x(-8.5), 2.1, 17.5 + i * 0.55], 0.24);
    for (let i = 0; i < 5; i++) p.b(mat.joist).box(18, 0.55, 0.55, x(-18), 4.9, 17.5 + i * 0.68);
    for (let i = 0; i < 3; i++) p.b(mat.steelDark).box(18.5, 0.14, 0.9, x(-18), 7.5, 17.7 + i * 1.1).box(18.5, 0.9, 0.12, x(-18), 7.95, 17.7 + i * 1.1).box(18.5, 0.14, 0.9, x(-18), 8.4, 17.7 + i * 1.1);
    for (let i = 0; i < 4; i++) p.c(mat.duct).rod([x(-26.5), 10.5, 17.7 + i * 0.75], [x(-9.5), 10.5, 17.7 + i * 0.75], 0.3);

    { // press brake
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(12, 3.4, 1.4), body, 0, 7.4, 0), mesh(new THREE.BoxGeometry(12, 3, 1.4), body, 0, 1.8, 0), mesh(new THREE.BoxGeometry(1, 8.8, 3.4), dark, -6, 4.6, 0.6), mesh(new THREE.BoxGeometry(1, 8.8, 3.4), dark, 6, 4.6, 0.6),
        mesh(new THREE.BoxGeometry(11, 0.9, 0.3), mat.steel, 0, 5.4, 0), mesh(new THREE.BoxGeometry(11, 0.5, 0.5), mat.steel, 0, 3.5, 0), mesh(new THREE.BoxGeometry(12, 0.4, 1.5), mat.orange, 0, 8.9, 0), mesh(new THREE.BoxGeometry(7, 0.1, 2.6), mat.duct, 0, 3.95, -1.4));
      mergeByMat(g); g.position.set(x(3), 0.05, 18.2); p.add(g);
    }

    // welding bay: curtains, steel table, a frame being welded, gas bottles
    p.b(curtain).box(0.08, 6.4, 9.5, x(18.8), 3.9, 15.4); p.b(mat.steelDark).box(0.18, 0.18, 9.8, x(18.8), 7.2, 15.4).box(0.18, 7.2, 0.18, x(18.8), 3.6, 10.6);
    p.b(mat.steelDark).box(9, 0.5, 4.6, x(26), 3, 14.4); for (const a of [-4, 4]) for (const b of [-1.8, 1.8]) p.b(mat.steelDark).box(0.4, 2.8, 0.4, x(26 + a), 1.4, 14.4 + b);
    p.b(mat.steel).box(7, 0.4, 0.4, x(26), 3.5, 13).box(7, 0.4, 0.4, x(26), 3.5, 15.8).box(0.4, 0.4, 3, x(22.6), 3.5, 14.4).box(0.4, 0.4, 3, x(29.4), 3.5, 14.4).box(0.4, 2.6, 0.4, x(26), 4.9, 13).box(0.4, 2.6, 0.4, x(22.6), 4.9, 13);
    p.b(mat.orange).box(1.8, 2.4, 2.6, x(32.4), 1.5, 17.6); p.c(mat.gear).rod([x(33.6), 0, 14], [x(33.6), 4.8, 14], 0.42).rod([x(33.6), 0, 12.8], [x(33.6), 4.8, 12.8], 0.42);
    // finished railings and a pallet of brackets waiting to ship by the big door
    for (const z of [6.4, 7.6]) { p.b(dark).box(9, 0.25, 0.25, x(29.5), 3.7, z).box(9, 0.2, 0.2, x(29.5), 0.7, z); for (let i = 0; i <= 12; i++) p.b(dark).box(0.14, 3, 0.14, x(25.2 + i * 0.72), 2.2, z); }
    p.b(mat.lumber).box(4.4, 0.5, 4.4, x(29.5), 0.35, -13); p.b(mat.steel).box(1.7, 1.1, 1.7, x(28.5), 1.2, -14).box(1.7, 1.1, 1.7, x(30.5), 1.2, -14).box(1.7, 1.1, 1.7, x(28.5), 1.2, -12).box(1.7, 1.1, 1.7, x(30.5), 1.2, -12).box(1.7, 1.1, 1.7, x(29.5), 2.35, -13);

    // bridge crane: travels the shop with a steel beam on the hook
    const bridge = new THREE.Group();
    bridge.add(mesh(new THREE.BoxGeometry(1, 1.5, 43), mat.yellow, 0, 17.6, 0), mesh(new THREE.BoxGeometry(3.6, 0.9, 1), dark, 0, 17, -21.3), mesh(new THREE.BoxGeometry(3.6, 0.9, 1), dark, 0, 17, 21.3));
    const hoist = new THREE.Group();
    hoist.add(mesh(new RoundedBoxGeometry(2, 1.5, 2.4, 2, 0.2), mat.orange, 0, 16.2, 0), mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 8), mat.steelDark, 0, 13.8, 0), mesh(new THREE.BoxGeometry(10, 0.12, 0.9), mat.steel, 0, 11.9, 0), mesh(new THREE.BoxGeometry(10, 1, 0.12), mat.steel, 0, 11.4, 0), mesh(new THREE.BoxGeometry(10, 0.12, 0.9), mat.steel, 0, 10.9, 0));
    bridge.add(hoist); bridge.position.x = SX; p.add(bridge);

    // people
    p.as("pop", () => {
    worker(p, [x(-23.6), 0.05, -11], -Math.PI / 2, "point"); worker(p, [x(-24.6), 0.05, 13], -Math.PI / 2, "hammer");
    worker(p, [x(-9), 0.05, -4.9], Math.PI, "look"); worker(p, [x(-13), 0.05, 4.7], 0, "hammer"); worker(p, [x(1), 0.05, 11.3], Math.PI, "bend");
    worker(p, [x(4), 0.05, 14.6], 0, "carry"); worker(p, [x(24), 0.05, 11], 0, "bend"); worker(p, [x(-22), 0.05, -0.8], 0, "walk", { walk: [x(30), -0.8], speed: 3 });
    });

    // light from the welding and plasma arcs, and the sparks they throw
    const glowTex = tex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "#fff"); r.addColorStop(0.25, "rgba(190,220,255,.8)"); r.addColorStop(1, "rgba(120,170,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
    const glow = (size) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.scale.setScalar(size); return s; };
    const weldAt = new THREE.Vector3(x(24.6), 3.9, 13), weld = glow(11), cut = glow(6.5);
    weld.position.copy(weldAt); p.add(weld, { mode: "pop" }); p.add(cut, { mode: "pop" });
    const N = small ? 36 : 70, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N);
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffb259, size: 0.75, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); sparks.frustumCulled = false; p.add(sparks, { mode: "pop" });
    const face = (g) => { g.position.set(SHOP.x + SX, 0, SHOP.z); g.rotation.y = Math.PI; };
    face(p.done());
    { // the shell: four walls, roll-up doors, a gabled metal roof and the sign
      const q = part(0, { at: 0, from: "drop", dur: 0.7, place: "shell" }), EH = 17, RH = 6.5, sheet = M(0x7c868f, { metalness: 0.5, roughness: 0.45 }); pbr(sheet, "corrugated_iron_02", 5, { diff: 0, nor: 1.1, ao: 0.4, rough: 0.6 });
      const roofM = M(0x3a4148, { metalness: 0.55, roughness: 0.45 });
      q.b(sheet).box(HX * 2 + 1, EH, 0.6, SX, EH / 2 - 0.3, HZ).box(HX * 2 + 1, EH, 0.6, SX, EH / 2 - 0.3, -HZ).box(0.6, EH, HZ * 2, x(-HX), EH / 2 - 0.3, 0).box(0.6, EH, HZ * 2, x(HX), EH / 2 - 0.3, 0);
      for (const v of [-24, 0, 24]) { q.b(mat.roll).box(13, 11.4, 0.4, x(v), 5.4, -HZ - 0.25); q.b(dark).box(14, 0.7, 0.7, x(v), 11.4, -HZ - 0.3).box(0.6, 11.4, 0.7, x(v - 6.8), 5.4, -HZ - 0.3).box(0.6, 11.4, 0.7, x(v + 6.8), 5.4, -HZ - 0.3); }
      q.b(mat.orange).box(HX * 2 + 1.2, 0.6, 0.5, SX, 12.6, -HZ - 0.2);
      const tri = new THREE.Shape(); tri.moveTo(-HZ, 0); tri.lineTo(HZ, 0); tri.lineTo(0, RH); tri.closePath();
      const ends = mesh(new THREE.ExtrudeGeometry(tri, { depth: HX * 2 + 0.4, bevelEnabled: false }), sheet, x(-HX - 0.2), EH - 0.35, 0); ends.rotation.y = Math.PI / 2; q.add(ends);
      const sl = Math.hypot(HZ + 1.6, RH), an = Math.atan2(RH, HZ);
      for (const k of [-1, 1]) { const r = mesh(new THREE.BoxGeometry(HX * 2 + 4, 0.45, sl), roofM, SX, EH + RH / 2 - 0.35, k * (HZ / 2 + 0.6)); r.rotation.x = k * an; q.add(r); }
      const t = logoTex(256, "#f1f2f3", true), w = 26, h = w * t.image.height / t.image.width, sg2 = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), SX, 18.6, -HZ - 1.75); sg2.rotation.y = Math.PI;
      q.add(sg2); q.b(dark).box(w + 0.8, h + 0.8, 0.4, SX, 18.6, -HZ - 1.5);
      face(q.done());
      const y = part(0, { at: 0, from: "drop", dur: 0.2, place: "world" });
      y.b(mat.asphalt).box(80, 0.16, 18, SHOP.x, -0.45, SHOP.z + HZ + 10).box(14, 0.16, 34, 83, -0.47, -72).box(60, 0.16, 14, 60, -0.46, -90);
      y.done();
    }

    const cutAt = new THREE.Vector3();
    shopTick = (t, dt) => {
      for (const [m, w] of [[router, 0.33], [plasma, 0.24]]) { m.g.position.x = x(m.cx) + Math.sin(t * w) * m.w; m.head.position.z = Math.sin(t * w * 3.7) * m.d; }
      bridge.position.x = SX - 2 + Math.sin(t * 0.09) * 17; hoist.position.z = 9 + Math.sin(t * 0.13) * 5;
      cutAt.set(plasma.g.position.x + 1, 2.5, plasma.cz + plasma.head.position.z); cut.position.copy(cutAt);
      const on = Math.sin(t * 0.9) > -0.55; // the welder stops now and then
      weld.material.opacity = on ? 0.55 + Math.random() * 0.45 : 0; cut.material.opacity = 0.6 + Math.random() * 0.4;
      for (let i = 0; i < N; i++) {
        const j = i * 3;
        if ((life[i] -= dt) <= 0) {
          const from = i % 2 ? cutAt : weldAt, a = Math.random() * 6.283, v = 2 + Math.random() * 5;
          pos[j] = from.x; pos[j + 1] = i % 2 || on ? from.y : -9; pos[j + 2] = from.z;
          vel[j] = Math.cos(a) * v; vel[j + 1] = 3 + Math.random() * 5; vel[j + 2] = Math.sin(a) * v; life[i] = 0.3 + Math.random() * 0.6;
        }
        vel[j + 1] -= 24 * dt; pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      }
      sg.attributes.position.needsUpdate = true;
    };
  }

  /* ---------- the deep sewer dig west of the site ----------
     Always there: an open trench with bedding, shield, concrete pipe and manhole, and a retaining wall behind it. */
  const DX = -136, DZ = 22, PW = 33, PD = 12, DEEP = 11; // centre, half length, half width, depth
  ground.geometry = (() => {
    const s = new THREE.Shape(); s.absarc(0, 0, 2400, 0, Math.PI * 2);
    const h = new THREE.Path(), y = -DZ; h.moveTo(DX - PW, y - PD); h.lineTo(DX - PW, y + PD); h.lineTo(DX + PW, y + PD); h.lineTo(DX + PW, y - PD); h.closePath();
    s.holes.push(h); return new THREE.ShapeGeometry(s, 48);
  })();
  let digTick = null;
  {
    { // sloped and benched sides, one ring after another down to the bottom
      const rings = [[PW, PD, 0], [PW - 1.5, PD - 3.2, -4.6], [PW - 1.8, PD - 5, -4.9], [PW - 3, PD - 6.6, -DEEP]], pos = [];
      const c = (r, i) => [(i === 0 || i === 3 ? -1 : 1) * r[0], r[2], (i < 2 ? -1 : 1) * r[1]];
      const quad = (a, b, d, e) => pos.push(...a, ...b, ...d, ...a, ...d, ...e);
      for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(c(rings[k], i), c(rings[k + 1], i), c(rings[k + 1], j), c(rings[k], j)); }
      const b = rings.at(-1); quad(c(b, 0), c(b, 3), c(b, 2), c(b, 1));
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals();
      const m = pbr(M(0xa98a6c, { roughness: 1, side: THREE.DoubleSide }), "dry_ground_rocks", 9, { tint: 0.7, nor: 1.4, macro: 0.6 });
      const pit = mesh(g, m, DX, -0.62, DZ); pit.receiveShadow = true; scene.add(pit);
    }
    const p = part(0, { at: 0, from: "grow", gap: 0.004, dur: 0.6, place: "world" });
    const x = (v) => DX + v, z = (v) => DZ + v, BOT = -DEEP - 0.6;
    const conc = pbr(M(0xd4d1ca, { roughness: 0.9, side: THREE.DoubleSide }), "concrete_floor_02", 7, { diff: 0.35, nor: 0.5, ao: 0.3 });
    const gravel = M(0x8f8b84, { roughness: 1 }), shield = M(0xe9b53a, { metalness: 0.3, roughness: 0.5 }), form = M(0xc99a5e, { roughness: 0.75 });

    // the excavator, first on site
    const made = makeExcavator(), boom2 = made.boom;
    made.ex.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    made.ex.position.set(x(10), -0.5, z(-PD - 9)); p.add(made.ex, { keepShadow: true, mode: "pop" });
    // spoil piles from the dig
    p.as("pop", () => [[-41, -6, 7, 4.6], [-43, 5, 8, 5.2], [-40, 14, 6, 3.8]].forEach(([a, b, w, h], i) => { const s = mesh(heapGeo(1, 20 + i), mat.soil, x(a), -0.8, z(b)); s.scale.set(w, h, w * 1.05); p.add(s); }));
    p.pause(0.5);

    // retaining wall behind the excavator: footing, finished bays, then the bay still in forms with its steel showing
    const wz = z(-46);
    p.b(conc).box(66, 1.2, 9, x(0), -0.3, wz + 1);
    for (let i = 0; i < 4; i++) p.b(conc).box(11.7, 11, 1.4, x(-27 + i * 12), 5.6, wz);
    for (let i = 0; i < 4; i++) p.b(conc).box(12, 0.7, 2, x(-27 + i * 12), 11.4, wz);
    p.b(mat.soil).box(48, 10.4, 16, x(-9), 4.7, wz - 8.8);
    for (let i = 0; i < 11; i++) p.c(mat.rebar).rod([x(16.2 + i * 1.5), 0, wz], [x(16.2 + i * 1.5), 12.4, wz], 0.09);
    for (let i = 0; i < 6; i++) p.c(mat.rebar).rod([x(15.4), 1.8 + i * 1.9, wz], [x(32), 1.8 + i * 1.9, wz], 0.08);
    for (let i = 0; i < 2; i++) p.b(form).box(4, 9.5, 0.25, x(17.6 + i * 4.1), 5, wz + 1);
    for (let i = 0; i < 3; i++) p.b(mat.lumber).beam([x(16.5 + i * 3.6), 7.5, wz + 1.2], [x(16.5 + i * 3.6), 0.2, wz + 6.5], 0.35);

    // down in the trench
    p.b(gravel).box(PW * 2 - 7, 0.7, 6.4, x(0), BOT + 0.35, z(0));
    const PIPE = new THREE.LatheGeometry([[2.1, -4], [2.75, -4], [2.75, 2.9], [3.15, 3.1], [3.15, 4], [2.1, 4], [2.1, -4]].map(([a, b]) => new THREE.Vector2(a, b)), 36); PIPE.rotateZ(-Math.PI / 2);
    const RING = new THREE.LatheGeometry([[2.7, -1.5], [3.4, -1.5], [3.4, 1.5], [2.7, 1.5], [2.7, -1.5]].map(([a, b]) => new THREE.Vector2(a, b)), 36);
    p.as("pop", () => {
      for (const a of [-25, -17]) p.b(conc, PIPE).box(1, 1, 1, x(a), BOT + 3.6, z(0));
      for (let i = 0; i < 4; i++) p.b(conc, RING).box(1, 1, 1, x(-10), BOT + 2.2 + i * 3, z(0)); // manhole going up to street level
      for (const a of [-2.5, 5.5]) p.b(conc, PIPE).box(1, 1, 1, x(a), BOT + 3.6, z(0));
    });
    // trench shield where the crew is working
    for (const s of [-1, 1]) { p.b(shield).box(18, 8, 0.45, x(11), BOT + 4.4, z(s * 4.7)); for (const a of [2.6, 11, 19.4]) p.b(mat.steelDark).box(0.5, 8.2, 0.6, x(a), BOT + 4.5, z(s * 4.8)); }
    p.as("growz", () => { for (const a of [2.6, 19.4]) for (const y of [2.6, 7.6]) p.b(mat.steelDark).box(0.5, 0.5, 9.4, x(a), BOT + y, z(0)); });
    // ladder out, stock at the edge, guard rail and cones
    for (const s of [-0.6, 0.6]) p.b(mat.orange).beam([x(24 + s), BOT + 0.6, z(2.4)], [x(24 + s), 2.6, z(PD - 1.6)], 0.16);
    for (let i = 0; i < 10; i++) { const k = 0.05 + i * 0.09; p.b(mat.orange).box(1.2, 0.14, 0.14, x(24), BOT + 0.6 + (2 - BOT) * k, z(2.4 + (PD - 4) * k)); }
    p.as("pop", () => {
      for (const [a, y] of [[-20, 2.3], [-11, 2.3], [-2, 2.3]]) p.b(conc, PIPE).box(1, 1, 1, x(a), y, z(PD + 6));
      for (const a of [9, 17]) p.b(conc, RING).box(1, 1, 1, x(a), 1, z(PD + 6.5));
      const CONE = new THREE.ConeGeometry(0.5, 1, 14);
      for (let i = 0; i < 6; i++) p.b(mat.orange, CONE).box(1.5, 2.4, 1.5, x(-30 + i * 12), 0.7, z(PD + 1.6));
    });
    // the next length of pipe on its way down
    const hang = new THREE.Group();
    hang.add(mesh(PIPE, conc, 0, 0, 0));
    for (const a of [-2.4, 2.4]) { const c = mesh(new THREE.CylinderGeometry(0.09, 0.09, 6.2, 6), mat.steelDark, a / 2, 5.5, 0); c.rotation.z = a > 0 ? 0.4 : -0.4; hang.add(c); const b = mesh(new THREE.TorusGeometry(2.85, 0.1, 6, 28), mat.steelDark, a, 0, 0); b.rotation.y = Math.PI / 2; hang.add(b); }
    hang.position.set(x(12), -3.2, z(-1)); hang.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); p.add(hang, { keepShadow: true, mode: "pop" });
    p.as("pop", () => {
      worker(p, [x(16.5), BOT + 0.75, z(1.4)], -Math.PI / 2, "overhead"); worker(p, [x(-20), BOT + 0.75, z(-3.9)], 0.6, "shovel"); worker(p, [x(21), BOT + 0.75, z(0)], -1.5, "look");
      worker(p, [x(19), -0.4, z(PD + 3)], Math.PI + 0.5, "point"); worker(p, [x(20), -0.4, wz + 3], Math.PI, "hammer"); worker(p, [x(-28), -0.4, z(PD + 3)], 0, "walk", { walk: [x(6), z(PD + 3)], speed: 2.6 });
    });
    p.done();
    digTick = (t) => {
      boom2.rotation.x = Math.sin(t * 0.5) * 0.05 - 0.12;
      hang.position.y = -3.4 + Math.sin(t * 0.5) * 0.7; hang.rotation.y = Math.sin(t * 0.37) * 0.07;
    };
  }

  /* ---------- trade by trade: one room, opened up, built trade by trade ----------
     view.place "room", east of the site. Restroom on the left, break room on the right.
     Each trade is its own part with a window of view.grow: win [start, finished, leaves]. */
  {
    const T = 10, x = (v) => SX + v, WX = 16, WZ = 11, H = 11, PX = -2, PZ = 1; // half sizes, wall height, partition line and its front end
    const trade = (i, from, gap, dur = 0.5) => part(0, { at: 0, from, gap, dur, place: "room", win: [(i - 0.12) / T, (i + 0.5) / T, 9] });
    const crewOf = (i) => part(0, { at: 0, from: "pop", gap: 0.05, dur: 0.4, place: "room", win: [(i - 0.1) / T, (i + 0.1) / T, (i + 0.86) / T] }); // a trade's people and materials leave with it
    const copper = M(0xb8703c, { metalness: 0.85, roughness: 0.3 }), pvc = M(0xeff0ee, { roughness: 0.4 }), boxBlue = M(0x3a78d6, { roughness: 0.5 }), wire = M(0xe6c34a, { roughness: 0.5 });
    const batt = M(0xe9b7ae, { roughness: 1 }), board = M(0xb9bec2, { roughness: 0.95 }), mud = M(0xf3f3f0, { roughness: 0.95 });
    const tileW = M(0xe3e8e8, { roughness: 0.12, metalness: 0.05 }), tileA = M(0x2f5a63, { roughness: 0.14, metalness: 0.1 }), tileF = [M(0x565d63, { roughness: 0.35 }), M(0x666d73, { roughness: 0.35 })];
    const paint = M(0xece5d8, { roughness: 0.85 }), accent = M(0x2f4658, { roughness: 0.85 }), plank = [M(0xb07c4a, { roughness: 0.5 }), M(0xa06d3e, { roughness: 0.5 }), M(0xbd8a57, { roughness: 0.5 })];
    const oak = M(0x8f5d33, { roughness: 0.5 }), stoneTop = M(0xe9e8e4, { roughness: 0.2 }), dark = M(0x23272b, { metalness: 0.5, roughness: 0.4 }), china = M(0xf7f8f8, { roughness: 0.12 });
    const WIN = [4.2, 11, 4, 8.6]; // window in the back wall: x from, x to, sill, head
    const bays = []; // stud spaces [along, wall]
    { // the slab is there from the start
      const p = part(0, { at: 0, from: "rise", dur: 0.4, place: "room", win: [-1, 0, 9] });
      p.b(mat.concrete).box(WX * 2 + 3, 0.8, WZ * 2 + 3, SX, -0.35, 0); p.done();
    }
    { // 1 framing: tracks, studs 16 in. on centre, window header and sill
      const p = trade(0, "grow", 0.02), s = mat.joist;
      p.b(s).box(WX * 2, 0.16, 0.5, SX, 0.12, -WZ).box(0.5, 0.16, WZ * 2, x(-WX), 0.12, 0).box(0.5, 0.16, WZ + PZ, x(PX), 0.12, (PZ - WZ) / 2);
      for (let v = -WX; v <= WX + 0.01; v += 4 / 3) { const w = v > WIN[0] - 0.2 && v < WIN[1] + 0.2;
        if (w) p.b(s).box(0.17, WIN[2] - 0.2, 0.48, x(v), WIN[2] / 2, -WZ).box(0.17, H - WIN[3], 0.48, x(v), (H + WIN[3]) / 2, -WZ); else p.b(s).box(0.17, H, 0.48, x(v), H / 2, -WZ);
        bays.push([v + 2 / 3, "n", w || (v + 4 / 3 > WIN[0] && v < WIN[1])]); }
      for (let v = -WZ + 4 / 3; v <= WZ; v += 4 / 3) { p.b(s).box(0.48, H, 0.17, x(-WX), H / 2, v); bays.push([v - 2 / 3, "w"]); }
      for (let v = -WZ + 4 / 3; v <= PZ + 0.01; v += 4 / 3) { p.b(s).box(0.48, H, 0.17, x(PX), H / 2, v); bays.push([v - 2 / 3, "p"]); }
      p.b(s).box(WIN[1] - WIN[0] + 0.4, 0.4, 0.5, x((WIN[0] + WIN[1]) / 2), WIN[2] - 0.2, -WZ).box(WIN[1] - WIN[0] + 0.4, 0.7, 0.5, x((WIN[0] + WIN[1]) / 2), WIN[3] + 0.35, -WZ);
      p.b(s).box(WX * 2, 0.16, 0.5, SX, H, -WZ).box(0.5, 0.16, WZ * 2, x(-WX), H, 0).box(0.5, 0.16, WZ + PZ, x(PX), H, (PZ - WZ) / 2);
      p.done();
      const c = crewOf(0); for (let i = 0; i < 7; i++) c.b(s).box(9, 0.22, 0.5, x(7), 0.2 + (i >> 1) * 0.26, 6.5 + (i % 2) * 0.6);
      worker(c, [x(2.2), 0.1, -8.6], Math.PI, "hammer"); worker(c, [x(-12.8), 0.1, 3], -Math.PI / 2, "overhead"); c.done();
    }
    { // 2 plumbing: copper supply through the studs, white drains and vents
      const p = trade(1, "grow", 0.12), zc = -WZ;
      p.c(copper).rod([x(12), 3.1, zc], [x(-15), 3.1, zc], 0.09).rod([x(12), 3.7, zc], [x(-15), 3.7, zc], 0.09);
      p.c(pvc).rod([x(12), 1.5, zc], [x(-15.4), 0.9, zc], 0.2);
      for (const v of [-13, -9, 7]) p.c(copper).rod([x(v - 0.35), 3.7, zc], [x(v - 0.35), 2.2, zc + 0.7], 0.08).rod([x(v + 0.35), 3.1, zc], [x(v + 0.35), 2.2, zc + 0.7], 0.08);
      for (const v of [-13, -9, -4.6, 7]) { p.c(pvc).rod([x(v), 1.1, zc], [x(v), 1.8, zc + 0.8], 0.17); if (v !== 7) p.c(pvc).rod([x(v), 1.1, zc], [x(v), H + 1.4, zc], 0.17); }
      p.c(copper).rod([x(-15.4), 0.2, zc], [x(-15.4), 3.8, zc], 0.12);
      p.done();
      const c = crewOf(1); for (let i = 0; i < 6; i++) c.c(i < 3 ? copper : pvc).rod([x(-13), 0.25 + (i % 3 ? 0.1 : 0), 4 + i * 0.4], [x(-4), 0.25 + (i % 3 ? 0.1 : 0), 4 + i * 0.4], i < 3 ? 0.1 : 0.18);
      worker(c, [x(-11), 0.1, -8], Math.PI, "bend"); worker(c, [x(-5), 0.1, -6.5], Math.PI, "look"); c.done();
    }
    { // 3 electrical: panel, boxes, cable through the studs
      const p = trade(2, "grow", 0.07);
      p.b(mat.gear).box(0.5, 3.6, 1.7, x(-WX + 0.1), 5.6, 7);
      for (const v of [6.6, 7, 7.4]) p.c(mat.steel).rod([x(-WX), 7.4, v], [x(-WX), H + 0.4, v], 0.09);
      p.c(wire).rod([x(-WX), 8.8, 6.6], [x(-WX), 8.8, -WZ], 0.07).rod([x(-WX), 9.2, -WZ], [x(WX), 9.2, -WZ], 0.07).rod([x(PX), 8.8, -WZ], [x(PX), 8.8, PZ], 0.07);
      const drop = (a, b, y) => { p.c(wire).rod([a, 9, b], [a, y, b], 0.06); p.b(boxBlue).box(0.45, 0.62, 0.45, a, y, b); };
      for (const v of [-11, -6.2, 1, 3, 12.4, 15]) drop(x(v), -WZ + 0.05, v < -2 ? 4.6 : 4.3); for (const v of [-7, -2, 3]) drop(x(-WX + 0.05), v, 1.6); for (const v of [-7, -1]) drop(x(PX), v, v < -5 ? 1.6 : 4.3);
      for (const v of [-11, -7.6]) drop(x(v), -WZ + 0.05, 8.2);
      p.done();
      const c = crewOf(2); c.c(wire).rod([x(6), 0.1, 5], [x(6), 1.2, 5], 0.9).rod([x(8.4), 0.1, 5.4], [x(8.4), 1.2, 5.4], 0.9); c.b(mat.steelDark).box(2.4, 1, 1.2, x(-9), 0.6, 6);
      worker(c, [x(-13), 0.1, 6.6], -Math.PI / 2, "hammer"); worker(c, [x(2), 0.1, -8.4], Math.PI, "overhead"); c.done();
    }
    { // 4 HVAC: main duct along the top of the wall, drops and grilles
      const p = trade(3, "growx", 0.25);
      p.c(mat.duct).rod([x(-15.6), H + 1.5, -9.6], [x(15.6), H + 1.5, -9.6], 0.95);
      for (let v = -13; v <= 14; v += 4.5) p.c(mat.steel).rod([x(v - 0.05), H + 1.5, -9.6], [x(v + 0.12), H + 1.5, -9.6], 1.04);
      p.as("grow", () => { for (const v of [-12, 2, 13.4]) p.b(mat.duct).box(1.6, 1.6, 0.8, x(v), H + 0.1, -9.9); for (const v of [-12, 2, 13.4]) p.b(mat.white).box(2.2, 1.1, 0.14, x(v), 9.75, -10.45).box(1.9, 0.12, 0.2, x(v), 9.5, -10.42).box(1.9, 0.12, 0.2, x(v), 9.75, -10.42).box(1.9, 0.12, 0.2, x(v), 10, -10.42);
        p.b(mat.steelDark).box(0.4, 1.4, 1.6, x(-15.6), H + 0.6, -9.6).box(0.4, 1.4, 1.6, x(PX), H + 0.6, -9.6).box(0.4, 1.4, 1.6, x(15.4), H + 0.6, -9.6); });
      p.done();
      const c = crewOf(3); c.c(mat.duct).rod([x(4), 1.1, 6.4], [x(12), 1.1, 6.4], 0.95);
      worker(c, [x(5), 0.1, -7.6], Math.PI, "overhead"); worker(c, [x(-9), 0.1, -7], Math.PI, "overhead"); c.done();
    }
    { // 5 insulation: one batt in every stud space
      const p = trade(4, "grow", 0.035);
      for (const [v, w, open] of bays) {
        if (w === "n" && v < WX) { if (open) p.b(batt).box(1.12, WIN[2] - 0.6, 0.36, x(v), (WIN[2] - 0.2) / 2, -WZ).box(1.12, H - WIN[3] - 1, 0.36, x(v), (H + WIN[3] + 0.6) / 2, -WZ); else p.b(batt).box(1.12, H - 0.4, 0.36, x(v), H / 2, -WZ); }
        if (w === "w") p.b(batt).box(0.36, H - 0.4, 1.12, x(-WX), H / 2, v);
        if (w === "p") p.b(batt).box(0.36, H - 0.4, 1.12, x(PX), H / 2, v);
      }
      p.done();
      const c = crewOf(4); for (let i = 0; i < 6; i++) c.b(batt).box(3.6, 1.2, 1.8, x(6 + (i % 2) * 3.8), 0.75 + ((i / 2) | 0) * 1.25, 6);
      worker(c, [x(0.4), 0.1, -8.4], Math.PI, "overhead"); worker(c, [x(-13), 0.1, -2], -Math.PI / 2, "hammer"); c.done();
    }
    { // 6 drywall: 4-ft sheets, then tape and mud on every joint
      const p = trade(5, "grow", 0.05), F = -WZ + 0.31;
      for (let v = -WX + 2.3; v < WX; v += 4) { const a = v - 2, b = Math.min(v + 2, WX), cut = b > WIN[0] && a < WIN[1];
        if (!cut) p.b(board).box(b - a - 0.05, H, 0.11, x((a + b) / 2), H / 2 + 0.1, F);
        else { p.b(board).box(b - a - 0.05, WIN[2], 0.11, x((a + b) / 2), WIN[2] / 2 + 0.05, F).box(b - a - 0.05, H - WIN[3], 0.11, x((a + b) / 2), (H + WIN[3]) / 2 + 0.05, F);
          if (a < WIN[0]) p.b(board).box(WIN[0] - a, WIN[3] - WIN[2], 0.11, x((a + WIN[0]) / 2), (WIN[2] + WIN[3]) / 2, F); if (b > WIN[1]) p.b(board).box(b - WIN[1], WIN[3] - WIN[2], 0.11, x((b + WIN[1]) / 2), (WIN[2] + WIN[3]) / 2, F); } }
      for (let v = -WZ + 2.3; v < WZ; v += 4) p.b(board).box(0.11, H, Math.min(3.95, WZ - v + 2), x(-WX + 0.31), H / 2 + 0.1, Math.min(v, (v - 2 + WZ) / 2));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.b(board).box(0.11, H, 3.95, x(PX + s * 0.31), H / 2 + 0.1, -WZ + 2.2 + i * 4 - (i === 2 ? 0.2 : 0));
      p.b(board).box(0.74, H, 0.11, x(PX), H / 2 + 0.1, PZ + 0.3);
      for (let v = -WX + 4.3; v < WX - 1; v += 4) if (v < WIN[0] || v > WIN[1]) p.b(mud).box(0.55, H, 0.03, x(v), H / 2 + 0.1, F + 0.07);
      for (let v = -WZ + 4.3; v < WZ - 1; v += 4) p.b(mud).box(0.03, H, 0.55, x(-WX + 0.38), H / 2 + 0.1, v);
      for (let i = 1; i < 3; i++) p.b(mud).box(0.03, H, 0.55, x(PX + 0.38), H / 2 + 0.1, -WZ + 0.2 + i * 4);
      p.as("pop", () => { const cx = x((WIN[0] + WIN[1]) / 2), cy = (WIN[2] + WIN[3]) / 2, w = WIN[1] - WIN[0], h = WIN[3] - WIN[2]; // window set in the opening
        p.b(mat.glass).box(w, h, 0.06, cx, cy, -WZ - 0.05); p.b(dark).box(w, 0.18, 0.5, cx, WIN[2], -WZ + 0.12).box(w, 0.18, 0.5, cx, WIN[3], -WZ + 0.12).box(0.18, h, 0.5, x(WIN[0]), cy, -WZ + 0.12).box(0.18, h, 0.5, x(WIN[1]), cy, -WZ + 0.12).box(0.14, h, 0.3, cx, cy, -WZ); });
      p.done();
      const c = crewOf(5); for (let i = 0; i < 9; i++) c.b(board).box(9, 0.12, 4, x(8), 0.45 + i * 0.13, 6.4); c.b(mat.lumber).box(0.4, 0.35, 4, x(5), 0.22, 6.4).box(0.4, 0.35, 4, x(11), 0.22, 6.4); c.c(mat.white).rod([x(-9), 0.1, 3], [x(-9), 1.4, 3], 0.6);
      worker(c, [x(2), 0.1, -8.3], Math.PI, "overhead"); worker(c, [x(-12.8), 0.1, -3], -Math.PI / 2, "hammer"); c.done();
    }
    { // 7 tile: restroom floor, then the walls, course by course
      const p = trade(6, "pop", 0.018, 0.35), s = 1.65, x0 = -WX + 0.42;
      for (let j = 0; j < 13; j++) for (let i = 0; i < 8; i++) p.b(tileF[(i + j) % 2]).box(s - 0.06, 0.1, s - 0.06, x(x0 + s * (i + 0.5)), 0.14, -WZ + 0.45 + s * (j + 0.5) - 0.02);
      for (let k = 0; k < 9; k++) { const m = k === 6 ? tileA : tileW, y = 0.2 + 0.82 * (k + 0.5);
        for (let i = 0; i < 8; i++) p.b(m).box(s - 0.05, 0.77, 0.08, x(x0 + s * (i + 0.5)), y, -WZ + 0.44);
        for (let j = 0; j < 7; j++) p.b(m).box(0.08, 0.77, s - 0.05, x(-WX + 0.42), y, -WZ + 0.5 + s * (j + 0.5)); }
      p.done();
      const c = crewOf(6); for (let i = 0; i < 6; i++) c.b(i % 2 ? tileW : tileA).box(1.7, 0.6, 1.7, x(1.4 + (i % 3) * 2), 0.45 + ((i / 3) | 0) * 0.65, 3.4); c.c(mat.white).rod([x(-4.4), 0.2, 6], [x(-4.4), 1.5, 6], 0.6);
      worker(c, [x(-8), 0.15, 4.4], Math.PI, "bend"); worker(c, [x(-12), 0.15, -8], Math.PI, "hammer"); c.done();
    }
    { // 8 paint: walls rolled out, one accent wall
      const p = trade(7, "growx", 0.3, 0.8), F = -WZ + 0.42, a = PX + 0.4, up = (H + 7.7) / 2, h = H - 7.6;
      p.b(paint).box(WIN[0] - a, H, 0.05, x((WIN[0] + a) / 2), H / 2 + 0.1, F).box(WIN[1] - WIN[0], WIN[2] - 0.1, 0.05, x((WIN[0] + WIN[1]) / 2), WIN[2] / 2, F).box(WIN[1] - WIN[0], H - WIN[3] - 0.05, 0.05, x((WIN[0] + WIN[1]) / 2), (H + WIN[3]) / 2 + 0.13, F).box(WX - WIN[1], H, 0.05, x((WX + WIN[1]) / 2), H / 2 + 0.1, F);
      p.b(paint).box(13.3, h, 0.05, x((PX - WX) / 2), up + 0.06, F);
      p.as("growz", () => { p.b(paint).box(0.05, h, WZ + PZ, x(-WX + 0.42), up + 0.06, (PZ - WZ) / 2).box(0.05, H, WZ - PZ, x(-WX + 0.42), H / 2 + 0.1, (WZ + PZ) / 2); p.b(accent).box(0.05, H, WZ + PZ, x(PX + 0.42), H / 2 + 0.1, (PZ - WZ) / 2 + 0.1); });
      p.b(accent).box(0.85, H, 0.05, x(PX), H / 2 + 0.1, PZ + 0.38);
      p.done();
      const c = crewOf(7); for (const [v, m] of [[4, paint], [5.6, accent], [7.2, paint]]) c.c(m).rod([x(v), 0.15, 2], [x(v), 1.5, 2], 0.6); c.b(mat.stripe).box(12, 0.03, 5, x(7), 0.14, -7);
      worker(c, [x(2.2), 0.1, -7.6], Math.PI, "overhead", { prop: box(0.12, 5, 0.12, mat.lumber, 0.7, 3.4, 0.9) }); worker(c, [x(1.6), 0.1, -2.6], -Math.PI / 2, "overhead"); c.done();
    }
    { // 9 flooring: planks laid from the back wall forward, then the base
      const p = trade(8, "growx", 0.03, 0.35), x0 = PX + 0.42, x1 = WX - 0.1;
      for (let j = 0; j < 23; j++) { const z = -WZ + 0.9 + j * 0.93; let a = z > PZ + 0.4 ? -WX + 13.65 : x0, len = 3 + (j * 2.7) % 5, i = j;
        while (a < x1 - 0.05) { const b = Math.min(a + len, x1); p.b(plank[i++ % 3]).box(b - a - 0.03, 0.1, 0.9, x((a + b) / 2), 0.14, z); a = b; len = 7.5; } }
      p.b(mat.white).box(WX - PX - 0.4, 0.5, 0.12, x((WX + PX) / 2), 0.42, -WZ + 0.5); p.as("growz", () => p.b(mat.white).box(0.12, 0.5, WZ + PZ, x(PX + 0.5), 0.42, (PZ - WZ) / 2).box(0.12, 0.5, WZ - PZ - 0.2, x(-WX + 0.5), 0.42, (WZ + PZ) / 2));
      p.done();
      const c = crewOf(8); for (let i = 0; i < 5; i++) c.b(plank[i % 3]).box(7, 0.4, 1.2, x(-9), 0.4 + i * 0.42, 6);
      worker(c, [x(7), 0.15, 3], Math.PI, "bend"); worker(c, [x(12), 0.15, 5.4], -2.4, "bend"); c.done();
    }
    { // 10 millwork and fixtures: cabinets from the shop, counters, plumbing fixtures, lights, furniture
      const p = trade(9, "grow", 0.05), bz = -WZ + 1.7;
      for (let i = 0; i < 5; i++) { const cx = 0.3 + i * 2.95; p.b(oak).box(2.9, 3, 2.3, x(cx), 1.7, bz); p.b(M(0xa9713f, { roughness: 0.45 })).box(2.6, 2.6, 0.08, x(cx), 1.75, bz + 1.19); p.b(dark).box(1, 0.1, 0.15, x(cx), 2.8, bz + 1.28); }
      p.b(stoneTop).box(14.9, 0.22, 2.6, x(6.2), 3.3, bz + 0.05).box(14.9, 0.7, 0.1, x(6.2), 3.7, -WZ + 0.5);
      for (const [a, w] of [[0.9, 5.2], [13.4, 4]]) { p.b(oak).box(w, 2.7, 1.3, x(a), 7.5, -WZ + 1.1); for (let i = 0; i < 2; i++) p.b(dark).box(0.1, 0.9, 0.12, x(a + (i ? 0.3 : -0.3)), 6.8, -WZ + 1.8); p.b(oak).box(0.05, 2.7, 0.03, x(a), 7.5, -WZ + 1.77); p.b(mat.lamp).box(w - 0.4, 0.08, 0.2, x(a), 6.1, -WZ + 1.3); }
      p.b(mat.steelDark).box(2.2, 0.06, 1.4, x(7.5), 3.42, bz + 0.1); p.c(VM.chrome).rod([x(7.5), 3.4, bz - 0.8], [x(7.5), 4.7, bz - 0.8], 0.08).rod([x(7.5), 4.7, bz - 0.8], [x(7.5), 4.5, bz], 0.07);
      p.b(mat.rtu).box(2.8, 6.3, 2.5, x(PX + 2), 3.3, -3.2); p.b(dark).box(0.12, 2, 0.12, x(PX + 3.5), 4.6, -2.3).box(0.05, 0.06, 2.5, x(PX + 3.43), 2.5, -3.2);
      // restroom
      p.b(oak).box(7.4, 1.1, 2.2, x(-11), 2.6, -WZ + 1.7); p.b(stoneTop).box(7.8, 0.22, 2.4, x(-11), 3.25, -WZ + 1.7);
      for (const v of [-13, -9]) { p.c(china).rod([x(v), 3.3, -WZ + 1.8], [x(v), 3.75, -WZ + 1.8], 0.75); p.c(VM.chrome).rod([x(v), 3.3, -WZ + 0.85], [x(v), 4.4, -WZ + 0.85], 0.07).rod([x(v), 4.4, -WZ + 0.85], [x(v), 4.3, -WZ + 1.5], 0.06); }
      p.b(M(0xc9d6dc, { metalness: 1, roughness: 0.06 })).box(6.8, 3, 0.08, x(-11), 6.1, -WZ + 0.56); p.b(mat.lamp).box(6.4, 0.25, 0.3, x(-11), 7.95, -WZ + 0.7);
      p.b(china).box(1.6, 1.5, 0.8, x(-4.6), 2.6, -WZ + 0.95); p.c(china).rod([x(-4.6), 0.2, -WZ + 2.1], [x(-4.6), 1.5, -WZ + 2.1], 0.55).rod([x(-4.6), 1.5, -WZ + 2.3], [x(-4.6), 1.75, -WZ + 2.3], 0.95);
      p.c(VM.chrome).rod([x(PX - 0.7), 3, -WZ + 1], [x(PX - 0.7), 3, -WZ + 4.6], 0.08); p.b(dark).box(0.5, 1.2, 1, x(-WX + 0.8), 4.4, -4);
      // table, stools, plants, wall light
      p.b(oak).box(7, 0.22, 3.2, x(8), 3.1, 3.6); for (const a of [-3, 3]) p.b(dark).box(0.2, 3, 2.4, x(8 + a), 1.55, 3.6);
      for (const [a, b] of [[5.8, 1], [8, 1], [10.2, 1], [5.8, 6.2], [8, 6.2], [10.2, 6.2]]) { p.c(accent).rod([x(a), 1.75, b], [x(a), 1.95, b], 0.65); p.c(dark).rod([x(a), 0.2, b], [x(a), 1.75, b], 0.09).rod([x(a), 0.18, b], [x(a), 0.26, b], 0.6); }
      p.c(mat.white).rod([x(14.4), 0.2, 7.6], [x(14.4), 1.8, 7.6], 0.8); p.b(mat.plant, new THREE.IcosahedronGeometry(0.5, 1)).box(3, 3.4, 3, x(14.4), 3.3, 7.6);
      p.b(mat.lamp).box(0.2, 0.2, 3.4, x(PX + 0.6), 8.6, 0 - 1.6);
      p.done();
      const c = part(0, { at: 0, from: "pop", gap: 0.05, dur: 0.4, place: "room", win: [0.89, 0.93, 9] });
      worker(c, [x(0.6), 0.15, 5.4], 2.4, "look", { look: { noVest: true, skin: 1, pants: 0 } }); worker(c, [x(3), 0.15, 8.2], 2.9, "point"); c.done();
    }
  }

  /* ---------- the offices inside the building ----------
     view.place "office", drawn on the same spot as the trade room (only one of them shows at a time). Eight small rooms,
     four on each side of a corridor, numbered like the list in world.js. The front walls are cut low so you can look in. */
  const OFFICE = [...Array(8)].map((_, i) => [-18 + 12 * (i % 4), i < 4 ? -9 : 9]); // room centres, 12 ft square
  {
    const x = (v) => SX + v, LB = 9, LF = 4.6; // wall heights: back row, front row
    const put = (from, gap, dur = 0.45) => part(0, { at: 0, from, gap, dur, place: "office" });
    const wallM = M(0xe9e4da, { roughness: 0.9 }), cap = M(0x2b3036, { roughness: 0.6 }), oak = M(0x9a6a3e, { roughness: 0.5 }), oakL = M(0xc49a69, { roughness: 0.55 }), black = M(0x23272b, { metalness: 0.5, roughness: 0.45 });
    const clear = new THREE.MeshStandardMaterial({ color: 0xbfd6e2, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false }); NO_SHADOW.add(clear);
    const fab = [M(0x2f3a46, { roughness: 0.95 }), M(0x9a5a32, { roughness: 0.95 }), M(0x59636d, { roughness: 0.95 })], paper = M(0xf6f4ee, { roughness: 0.9 }), blue = M(0x2f5d86, { roughness: 0.8 }), steelC = M(0x7c8791, { metalness: 0.5, roughness: 0.4 });
    const screen = M(0x10141a, { roughness: 0.25, emissive: 0x3d6a94, emissiveIntensity: 0.55 }), leaf = new THREE.IcosahedronGeometry(0.5, 1), pot = M(0x3a3d41, { roughness: 0.6 });
    const carpet = [0x3f4a55, 0x4a4540, 0x55504a, 0x39424c, 0x6a5a48, 0x46505a, 0x4d4a45].map((c) => M(c, { roughness: 1 }));
    { // floor, corridor, a carpet in every room; the last room is still bare concrete
      const p = put("rise", 0);
      p.b(mat.concrete).box(50, 0.8, 32, SX, -0.35, 0); p.b(oakL).box(48, 0.06, 6, SX, 0.08, 0);
      OFFICE.forEach(([a, b], i) => { if (i < 7) p.b(carpet[i]).box(11.7, 0.06, 11.7, x(a), 0.08, b); });
      p.done();
    }
    { // walls: solid at the back and between rooms, glass onto the corridor with a doorway in each
      const p = put("grow", 0.02), w = (l, h, d, a, b) => { p.b(wallM).box(l, h, d, x(a), h / 2, b); p.b(cap).box(l + 0.06, 0.14, d + 0.06, x(a), h + 0.05, b); };
      w(48.4, LB, 0.4, 0, -15); w(0.4, LB, 12, -24, -9); w(0.4, LF, 12, -24, 9);
      for (const a of [-12, 0, 12, 24]) w(0.4, LB - 1.6, 12, a, -9);
      for (const a of [-12, 0]) w(0.4, LF, 12, a, 9);
      w(48.4, 0.5, 0.4, 0, 15);
      OFFICE.forEach(([a], i) => {
        if (i === 7) return;
        const back = i < 4, z = back ? -3 : 3, h = back ? 7 : LF;
        p.b(clear).box(7.8, h - 0.3, 0.08, x(a + 1.9), h / 2, z); p.b(black).box(7.9, 0.16, 0.24, x(a + 1.9), h, z).box(7.9, 0.2, 0.24, x(a + 1.9), 0.2, z);
        for (const v of [-2, 1.9, 5.8]) p.b(black).box(0.16, h, 0.24, x(a + v), h / 2, z);
        p.b(oak).box(0.18, Math.min(6.8, h), 3.4, x(a - 5.4), Math.min(6.8, h) / 2, z + (back ? -1.7 : 1.7)); // the door, standing open
      });
      p.done();
    }
    const p = put("pop", 0.012);
    const turned = (a, b, r, u, v) => [x(a + u * Math.cos(r) + v * Math.sin(r)), b - u * Math.sin(r) + v * Math.cos(r)];
    const chair = (a, b, r, f = 0) => p.unit(() => { const [bx, bz] = turned(a, b, r, 0, -0.8); p.b(fab[f]).box(1.7, 0.35, 1.7, x(a), 1.65, b, r).box(1.7, 1.7, 0.25, bx, 2.6, bz, r); p.c(black).box(0.22, 1.5, 0.22, x(a), 0.85, b).box(1.8, 0.12, 1.8, x(a), 0.18, b); });
    const desk = (a, b, r, w = 5.4) => p.unit(() => { // r: the way the person at it looks; the chair is behind
      const at = (u, v) => turned(a, b, r, u, v), top = at(0, 0), scr = at(0.6, 0.6), key = at(0.6, -0.5), pap = at(-1.6, -0.1);
      p.b(oak).box(w, 0.18, 2.7, top[0], 2.6, top[1], r); for (const s of [-1, 1]) { const l = at(s * (w / 2 - 0.2), 0); p.b(black).box(0.16, 2.5, 2.4, l[0], 1.35, l[1], r); }
      p.b(screen).box(2.2, 1.3, 0.1, scr[0], 3.75, scr[1], r); p.b(black).box(0.3, 0.6, 0.3, scr[0], 2.95, scr[1], r).box(1.5, 0.06, 0.5, key[0], 2.73, key[1], r); p.b(paper).box(0.9, 0.05, 1.2, pap[0], 2.72, pap[1], r + 0.2);
    });
    const plant = (a, b, s = 1) => p.unit(() => { p.c(pot).box(1.3 * s, 1.5 * s, 1.3 * s, x(a), 0.85 * s, b); p.b(mat.plant, leaf).box(2.1 * s, 2.9 * s, 2.1 * s, x(a), 2.7 * s, b); });
    const board = (t, w, h, a, y, b, r = 0) => { const o = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }), x(a), y, b); o.rotation.y = r; p.add(o); return o; };
    const staff = (a, b, r, act, top, o = {}) => worker(p, [x(a), 0.1, b], r, act, { ...o, look: { noVest: true, top, skin: (Math.abs(a) | 0) % 4, pants: (Math.abs(b) | 0) % 3 } });
    const tops = [M(0x5f83aa, { roughness: 0.9 }), M(0xe4e6e8, { roughness: 0.9 }), M(0x8d5b3c, { roughness: 0.9 }), M(0x3b444e, { roughness: 0.9 })];
    { // 0 proposal office: a desk facing the visitor's two chairs, drawings on the wall, plan rolls
      const [a, b] = OFFICE[0]; desk(a, b - 1, 0, 6); chair(a, b - 3.1, 0); staff(a, b - 3.1, 0, "sit", tops[0]); chair(a - 1.6, b + 2.6, Math.PI, 1); chair(a + 1.6, b + 2.6, Math.PI, 1);
      board(tex(512, 320, (g, W, H) => { g.fillStyle = "#1f4e79"; g.fillRect(0, 0, W, H); g.strokeStyle = "#dfeaf3"; g.lineWidth = 3; g.strokeRect(40, 40, 432, 240); g.beginPath(); for (const [q, r, s, t] of [[180, 40, 180, 180], [180, 130, 330, 130], [330, 40, 330, 280], [40, 200, 130, 200], [380, 170, 472, 170]]) { g.moveTo(q, r); g.lineTo(s, t); } g.stroke(); g.lineWidth = 1; for (let i = 0; i < 9; i++) { g.strokeRect(60 + i * 46, 292, 30, 10); } }), 6.4, 4, a, 5.9, b - 5.74);
      p.b(oak).box(3, 3, 1.4, x(a + 4.2), 1.6, b - 4.9); for (let i = 0; i < 5; i++) p.c(i % 2 ? paper : blue).rod([x(a + 3.2 + i * 0.5), 3.2, b - 4.9], [x(a + 3.2 + i * 0.5), 3.2, b - 3.6], 0.18); plant(a - 4.8, b - 4.7);
    }
    { // 1 planning office: the schedule on the wall, plans spread on a table with people around it
      const [a, b] = OFFICE[1];
      board(tex(768, 384, (g, W, H) => { g.fillStyle = "#f7f6f1"; g.fillRect(0, 0, W, H); g.fillStyle = "#2b3036"; g.fillRect(0, 0, W, 34); g.strokeStyle = "#d5d3cb"; for (let i = 1; i < 13; i++) { g.beginPath(); g.moveTo(i * 59, 34); g.lineTo(i * 59, H); g.stroke(); } [[20, 150, 0], [90, 190, 1], [230, 170, 0], [330, 140, 1], [380, 210, 2], [520, 130, 0], [600, 140, 2]].forEach(([l, n, c], i) => { g.fillStyle = ["#3f7aa8", "#f47b20", "#6b7680"][c]; g.fillRect(l, 56 + i * 45, n, 24); }); }), 9, 4.5, a, 5.7, b - 5.74);
      p.b(oakL).box(7, 0.2, 4, x(a), 3, b); for (const s of [-1, 1]) p.b(black).box(0.2, 2.8, 3.2, x(a + s * 3), 1.5, b); p.b(paper).box(4, 0.04, 2.6, x(a - 0.6), 3.13, b, 0.08); p.b(blue).box(2.6, 0.05, 1.8, x(a + 1.6), 3.15, b + 0.5, -0.2);
      p.c(paper).rod([x(a - 3), 3.25, b - 1.4], [x(a + 0.4), 3.25, b - 1.6], 0.14); staff(a - 1.4, b - 3, 0.2, "point", tops[1]); staff(a + 2, b - 3, -0.3, "look", tops[2]); staff(a + 0.4, b + 3.3, Math.PI, "look", tops[3]); plant(a + 4.8, b - 4.7);
    }
    { // 2 services: samples on shelves and a model of a building on a stand
      const [a, b] = OFFICE[2], sw = [0xb0673c, 0xd9cdb8, 0x6b7680, 0x2f5a63, 0xc99f63, 0x8c8f91, 0xe6e2da, 0x7a5433].map((c) => M(c, { roughness: 0.6 }));
      for (let k = 0; k < 4; k++) { p.b(oak).box(9, 0.16, 1.2, x(a), 1.4 + k * 1.7, b - 5.1); if (k < 3) for (let i = 0; i < 7; i++) p.b(sw[(i * 3 + k * 2) % 8]).box(0.95, 1.05, 0.5, x(a - 3.7 + i * 1.23), 2.02 + k * 1.7, b - 5); }
      p.b(mat.white).box(5, 2.8, 3.6, x(a), 1.5, b + 0.6); p.b(mat.plant2).box(4.6, 0.1, 3.2, x(a), 2.95, b + 0.6); p.b(mat.stone).box(2.4, 0.6, 1.5, x(a), 3.3, b + 0.5); p.b(mat.white).box(2.4, 0.7, 1.5, x(a), 3.95, b + 0.5).box(2.6, 0.12, 1.7, x(a), 4.35, b + 0.5);
      staff(a - 3.6, b + 1.4, 1.5, "look", tops[3]); staff(a + 3.8, b + 0.4, -1.5, "point", tops[0]);
    }
    { // 3 project room: our own job photos on the wall, a bench to look at them from
      const [a, b] = OFFICE[3];
      [["job-site", -3.4, 5.4, 3.6], ["job-crew", 1.3, 3, 3.6], ["job-tunnel", 4.1, 2.2, 3.6]].forEach(([n, u, w, h]) => {
        p.b(black).box(w + 0.3, h + 0.3, 0.12, x(a + u * 0.95), 5.7, b - 5.75);
        const t = texLoader.load(`/assets/img/${n}-640.webp`, (q) => { const k = (q.image.width / q.image.height) / (w / h); if (k > 1) { q.repeat.x = 1 / k; q.offset.x = (1 - 1 / k) / 2; } else { q.repeat.y = k; q.offset.y = (1 - k) / 2; } wake(); }); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
        board(t, w, h, a + u * 0.95, 5.7, b - 5.66);
      });
      p.b(fab[1]).box(6, 0.6, 1.8, x(a), 1.5, b + 1.4); for (const s of [-1, 1]) p.b(black).box(0.3, 1.2, 1.5, x(a + s * 2.5), 0.7, b + 1.4);
      staff(a - 2.6, b - 1.6, Math.PI, "look", tops[2]); staff(a + 1.2, b - 1.4, Math.PI + 0.3, "point", tops[1]); plant(a + 4.6, b + 3.8);
    }
    { // 4 reception: the front desk under the company name, somewhere to wait
      const [a, b] = OFFICE[4]; p.b(oak).box(6.4, 3.4, 1.4, x(a - 1), 1.8, b - 1); p.b(mat.white).box(6.8, 0.2, 1.9, x(a - 1), 3.6, b - 1); p.b(mat.orange).box(6.4, 0.2, 0.06, x(a - 1), 2.7, b - 0.27);
      p.b(screen).box(1.8, 1.1, 0.1, x(a), 4.3, b - 1.4); chair(a - 1.4, b - 3, 0); staff(a - 1.4, b - 3, 0, "sit", tops[1]);
      p.unit(() => p.b(fab[0]).box(2.4, 1.3, 6, x(a + 4.4), 0.85, b + 2.4).box(0.6, 1.5, 6, x(a + 5.3), 2, b + 2.4)); p.c(oakL).rod([x(a + 1.6), 1.3, b + 2.6], [x(a + 1.6), 1.45, b + 2.6], 1.1).rod([x(a + 1.6), 0.1, b + 2.6], [x(a + 1.6), 1.3, b + 2.6], 0.12); plant(a - 4.7, b + 4.4);
      staff(a - 1.6, b + 1.8, Math.PI, "look", tops[2]);
    }
    { // 5 meeting room: one table, six chairs, a screen on a stand
      const [a, b] = OFFICE[5]; p.b(oak).box(7, 0.22, 3.2, x(a), 2.7, b + 0.6); for (const s of [-1, 1]) p.b(black).box(0.3, 2.5, 2.2, x(a + s * 2.6), 1.4, b + 0.6);
      for (const u of [-2.2, 0, 2.2]) { chair(a + u, b - 1.9, 0, 2); chair(a + u, b + 3.1, Math.PI, 2); } p.b(paper).box(0.9, 0.05, 1.2, x(a - 2), 2.84, b + 0.2).box(0.9, 0.05, 1.2, x(a + 0.6), 2.84, b + 1.1);
      p.b(black).box(0.16, 2.9, 4.6, x(a + 5.3), 3.9, b + 0.4); const t = logoTex(256, "#f1f2f3", true), w = 3.6; board(t, w, w * t.image.height / t.image.width, a + 5.18, 3.9, b + 0.4, -Math.PI / 2);
      staff(a - 2.2, b - 1.9, 0, "sit", tops[0]); staff(a + 2.2, b - 1.9, 0, "sit", tops[3]); staff(a, b + 3.1, Math.PI, "sit", tops[1]);
    }
    { // 6 careers: an interview desk, lockers with hard hats on top
      const [a, b] = OFFICE[6]; desk(a - 0.6, b + 0.2, Math.PI / 2, 5); chair(a - 2.8, b + 0.2, Math.PI / 2); staff(a - 2.8, b + 0.2, Math.PI / 2, "sit", tops[3]); chair(a + 1.9, b + 0.2, -Math.PI / 2, 1); staff(a + 1.9, b + 0.2, -Math.PI / 2, "sit", tops[2]);
      for (let i = 0; i < 4; i++) { p.b(steelC).box(1.2, 4.2, 1.4, x(a + 0.2 + i * 1.3), 2.2, b - 4.9); p.b(black).box(0.1, 0.5, 0.06, x(a + 0.6 + i * 1.3), 2.6, b - 4.17); const h = mesh(PG.hat, PM.hat[i], x(a + 0.2 + i * 1.3), 4.35, b - 4.9); h.scale.setScalar(1.1); p.add(h); }
      plant(a - 4.7, b + 4.4);
    }
    { // 7 still being built out: studs, board and a crew. This one leads to the trades
      const [a, b] = OFFICE[7], s = mat.joist; for (let v = -6; v <= 6.01; v += 4 / 3) { p.b(s).box(0.17, 7, 0.4, x(a + v), 3.5, b - 6); if (v > -5.9) p.b(s).box(0.4, 7, 0.17, x(a + 6), 3.5, b + v); p.b(s).box(0.4, LF, 0.17, x(a - 6), LF / 2, b + v); }
      p.b(s).box(12, 0.16, 0.42, x(a), 7, b - 6).box(0.42, 0.16, 12, x(a + 6), 7, b).box(0.42, 0.16, 12, x(a - 6), LF, b);
      for (let i = 0; i < 6; i++) p.b(M(0xb9bec2, { roughness: 0.95 })).box(6, 0.13, 3.4, x(a + 1.4), 0.4 + i * 0.14, b + 3.4); p.b(mat.yellow).box(0.2, 6, 0.3, x(a - 3.6), 3, b - 3, 0.2).box(0.2, 6, 0.3, x(a - 2), 3, b - 3, 0.2); for (let k = 1; k < 6; k++) p.b(mat.yellow).box(1.6, 0.12, 0.3, x(a - 2.8), k, b - 3);
      worker(p, [x(a + 1.6), 0.1, b - 4], Math.PI, "overhead"); worker(p, [x(a - 3), 0.1, b + 2.6], -1.2, "hammer");
    }
    p.done();
    { const c = put("rise", 0); worker(c, [x(-22), 0.1, 0.6], 0, "walk", { walk: [x(20), 0.6], speed: 2.2, look: { noVest: true, top: tops[0], skin: 1 } }); c.done(); }
  }

  /* ---------- the ranch around the job: pasture, corral, horses, cattle, crops, barn, windmill, desert plants ----------
     Always there. Animals are instanced: three draws for each species however many there are. */
  let ranchTick = null;
  {
    let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, few = small || iOS;
    const still = (m, geo) => new Batch(m, geo || UNIT, { slot: () => 0, mode: "drop", dur: 0 });
    const put = (b, cast = false) => { if (!b.list.length) return null; const im = new THREE.InstancedMesh(b.geo, b.m, b.list.length); b.list.forEach((mm, i) => im.setMatrixAt(i, mm)); im.computeBoundingSphere(); im.castShadow = cast; im.receiveShadow = true; scene.add(im); return im; };
    const wood = M(0x6d5138, { roughness: 0.95 }), grey = M(0x8b7a66, { roughness: 0.95 }), tin = M(0x9aa0a3, { metalness: 0.6, roughness: 0.45 }), hay = M(0xc9a558, { roughness: 1 }), water = M(0x3d5f6e, { roughness: 0.08, metalness: 0.3 });

    // grass: soft-edged patches lying on the desert floor
    const grassTex = (a, b) => { const t = tex(512, 512, (g, w, h) => {
      const im = g.createImageData(w, h), d = im.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, u = x / w * 2 - 1, v = y / h * 2 - 1, r = Math.hypot(u, v) + 0.09 * Math.sin(Math.atan2(v, u) * 5 + 1) + 0.06 * Math.sin(Math.atan2(v, u) * 11), n = rnd(), k = 0.5 + 0.5 * Math.sin(x * 0.045 + Math.sin(y * 0.03) * 2) * Math.cos(y * 0.05);
        for (let c = 0; c < 3; c++) d[i + c] = (a[c] + (b[c] - a[c]) * k) * (0.82 + n * 0.3); d[i + 3] = 255 * Math.max(0, Math.min(1, (0.93 - r) * 3.2)) * (0.72 + n * 0.28); }
      g.putImageData(im, 0, 0); }); return t; };
    const flat = (w, d, x, z, map, y = -0.55, rot = 0) => { const o = mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), x, y, z); o.rotation.set(-Math.PI / 2, 0, rot); o.receiveShadow = true; o.renderOrder = -1; scene.add(o); return o; };
    const dry = grassTex([122, 116, 62], [92, 104, 50]), green = grassTex([86, 104, 48], [66, 92, 42]);
    flat(300, 250, -90, -262, dry, -0.56, 0.2); flat(330, 260, 150, -300, green, -0.57, -0.3); flat(280, 330, 300, -30, dry, -0.56, 0.1); flat(420, 200, 90, 262, dry, -0.56, 0.05);

    // rail fences
    const rail = (pts, posts = still(wood), rails = still(wood)) => {
      for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 9));
        for (let k = 0; k <= n; k++) posts.box(0.6, 5.4, 0.6, a[0] + (b[0] - a[0]) * k / n, 1.9, a[1] + (b[1] - a[1]) * k / n);
        for (const y of [1.2, 2.7, 4.2]) rails.beam([a[0], y, a[1]], [b[0], y, b[1]], 0.22, 0.42); }
      put(posts, true); put(rails, true);
    };
    rail([[-140, -190], [-30, -190], [-30, -272], [-140, -272], [-140, -190]]); // corral
    rail([[78, -200], [78, -250], [96, -370], [260, -370], [260, -190], [78, -190]]); // cattle pasture
    rail([[205, -95], [380, -95], [380, 60], [205, 60], [205, -95]]);
    rail([[-60, 168], [250, 168]]);

    // barn: weathered boards, tin roof, big doors
    { const B = new THREE.Group(), w = 44, d = 34, h = 15, rh = 11;
      B.add(mesh(new THREE.BoxGeometry(w, h, d), grey, 0, h / 2 - 0.6, 0));
      const gable = new THREE.Shape(); gable.moveTo(-d / 2, 0); gable.lineTo(d / 2, 0); gable.lineTo(0, rh); gable.closePath();
      const gg = new THREE.ExtrudeGeometry(gable, { depth: w, bevelEnabled: false }), g = mesh(gg, grey, -w / 2, h - 0.6, 0); g.rotation.y = Math.PI / 2; B.add(g);
      const sl = Math.hypot(d / 2 + 2, rh + 1.3), an = Math.atan2(rh, d / 2);
      for (const s of [-1, 1]) { const r = mesh(new THREE.BoxGeometry(w + 3, 0.4, sl), tin, 0, h + rh / 2 - 0.7, s * (d / 4 + 0.6)); r.rotation.x = s * an; B.add(r); }
      for (const s of [-1, 1]) { B.add(mesh(new THREE.BoxGeometry(12, 11, 0.3), wood, s * 0, 4.9, s * (d / 2 + 0.1))); for (const a of [-1, 1]) { const x = mesh(new THREE.BoxGeometry(0.5, 15.6, 0.2), mat.white, 0, 4.9, s * (d / 2 + 0.35)); x.rotation.z = a * 0.83; B.add(x); } for (const e of [-6, 6]) B.add(mesh(new THREE.BoxGeometry(0.6, 11, 0.3), mat.white, e, 4.9, s * (d / 2 + 0.3))); B.add(mesh(new THREE.BoxGeometry(12.6, 0.6, 0.3), mat.white, 0, 10.6, s * (d / 2 + 0.3))); }
      const bat = still(wood); for (let x = -w / 2; x <= w / 2; x += 2.2) bat.box(0.25, h, d + 0.24, x, h / 2 - 0.6, 0);
      const im = new THREE.InstancedMesh(UNIT, wood, bat.list.length); bat.list.forEach((m, i) => im.setMatrixAt(i, m)); B.add(im);
      B.traverse((o) => { o.castShadow = o.receiveShadow = true; }); B.position.set(22, 0, -224); B.rotation.y = 0.35; scene.add(B); }
    // round hay bales
    const bale = still(hay, CYL); for (const [x, z] of [[52, -206], [58, -210], [55, -217], [-10, -206], [150, -205], [158, -207], [230, -84], [238, -82]]) { const a = rnd() * 3, c = Math.cos(a) * 2.2, s = Math.sin(a) * 2.2; bale.rod([x - c, 1.9, z - s], [x + c, 1.9, z + s], 2.5); } put(bale, true);

    // windmill pumping into a stock tank
    const wheel = new THREE.Group();
    { const T = new THREE.Group(), leg = still(tin), H = 34;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) leg.beam([a * 4, -0.6, b * 4], [a * 0.5, H, b * 0.5], 0.3);
      for (let k = 0; k < 5; k++) { const y0 = k * 6.6, y1 = y0 + 6.6, r = (y) => 4 - 3.5 * y / H; for (let s = 0; s < 4; s++) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], p = c[s], q = c[(s + 1) % 4]; leg.beam([p[0] * r(y1), y1, p[1] * r(y1)], [q[0] * r(y1), y1, q[1] * r(y1)], 0.16); leg.beam([p[0] * r(y0), y0, p[1] * r(y0)], [q[0] * r(y1), y1, q[1] * r(y1)], 0.1); } }
      const im = new THREE.InstancedMesh(UNIT, tin, leg.list.length); leg.list.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true; T.add(im);
      const vane = still(tin); for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; dummy.position.set(Math.cos(a) * 4.4, Math.sin(a) * 4.4, 0); dummy.rotation.set(0, 0, a); dummy.rotateX(0.55); dummy.scale.set(4.4, 1.15, 0.06); vane._push(); }
      const vi = new THREE.InstancedMesh(UNIT, tin, 18); vane.list.forEach((m, i) => vi.setMatrixAt(i, m)); vi.castShadow = true; wheel.add(vi, mesh(new THREE.TorusGeometry(5, 0.09, 5, 30), tin), mesh(new THREE.SphereGeometry(0.7, 10, 8), tin));
      wheel.position.set(0, H + 1, 2.4); T.add(wheel, mesh(new THREE.BoxGeometry(0.3, 0.3, 11), tin, 0, H + 1, -3), mesh(new THREE.BoxGeometry(0.1, 3.6, 5), mat.orange, 0, H + 1, -9.5));
      T.add(mesh(new THREE.CylinderGeometry(7, 7, 2.4, 28, 1, true), tin, 14, 0.6, 3), mesh(new THREE.CircleGeometry(6.8, 28).rotateX(-Math.PI / 2), water, 14, 1.4, 3));
      T.position.set(-8, 0, -250); T.rotation.y = 0.7; scene.add(T); }

    // crops: rows of chile and cotton, a tractor working the turn rows
    const soilRows = tex(64, 64, (g) => { g.fillStyle = "#5d4532"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#6f5540"; g.fillRect(0, 0, 26, 64); for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`; g.fillRect(rnd() * 64, rnd() * 64, 3, 3); } });
    const bush = new THREE.IcosahedronGeometry(0.5, 0),  leafA = M(0x4d6236, { roughness: 0.9 }), leafB = M(0x66743f, { roughness: 0.9 }), boll = M(0xf1eee6, { roughness: 0.9 });
    const crop = (cx, cz, w, d, m, extra) => {
      const t = soilRows.clone(); t.repeat.set(w / 7, 1); t.needsUpdate = true;
      const o = mesh(new THREE.PlaneGeometry(w + 6, d + 8), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), cx, -0.53, cz); o.rotation.x = -Math.PI / 2; o.receiveShadow = true; scene.add(o);
      const b = still(m, bush), e = extra && still(extra, bush), step = few ? 6.4 : 4.2;
      for (let x = -w / 2 + 3; x < w / 2; x += 7) for (let z = -d / 2; z < d / 2; z += step) { const s = 2.6 + rnd() * 1.1, X = cx + x + (rnd() - 0.5) * 0.5, Z = cz + z; b.box(s, s * 0.85, few ? step : s * 1.35, X, 0.5, Z, rnd() * 0.5); if (e && rnd() < 0.5) e.box(0.7, 0.7, 0.7, X + (rnd() - 0.5) * 2, 1.7, Z); }
      put(b); if (e) put(e);
    };
    crop(-262, -190, 150, 150, leafA); crop(-262, 262, 170, 180, leafB, boll); crop(420, -270, 180, 190, leafB, boll);
    { const g = new THREE.Group(), body = VM.orange;
      g.add(mesh(new RoundedBoxGeometry(2.6, 2.4, 6.4, 2, 0.3), body, 0, 4, 2.6), mesh(new THREE.BoxGeometry(1.8, 1, 9), mat.steelDark, 0, 2.6, 0.6), mesh(new RoundedBoxGeometry(4.4, 4.4, 4.2, 2, 0.3), VM.glass, 0, 6.8, -1.6), mesh(new RoundedBoxGeometry(4.9, 0.4, 4.8, 2, 0.15), mat.white, 0, 9.2, -1.6), mesh(new THREE.CylinderGeometry(0.2, 0.2, 3, 8), mat.steelDark, 1, 6.4, 3.4));
      const tyre = (r, w, x, z) => { const o = mesh(new THREE.CylinderGeometry(r, r, w, 20), mat.rubber, x, r, z); o.rotation.z = Math.PI / 2; const c = mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.1, 14), mat.white, x, r, z); c.rotation.z = Math.PI / 2; g.add(o, c); };
      for (const s of [-1, 1]) { tyre(3, 1.7, s * 3.1, -2); tyre(1.9, 1.2, s * 2.6, 4.2); }
      for (let i = -4; i <= 4; i++) g.add(mesh(new THREE.BoxGeometry(0.3, 2.2, 0.3), mat.steelDark, i * 1.7, 1, -7.4)); g.add(mesh(new THREE.BoxGeometry(15, 0.5, 0.6), mat.steelDark, 0, 2.2, -7.4), mesh(new THREE.BoxGeometry(0.5, 0.5, 4), mat.steelDark, 0, 2.2, -5.6));
      mergeByMat(g); g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      drive(null, g, [[-345, -108], [-180, -108], [-180, -272], [-345, -272], [-345, -108]], 9, { s0: 60 }); }

    // animals: one merged, vertex-colored mesh each for the trunk, the neck and head, and a leg
    const paint = (geo, c, mtx) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); if (mtx) g.applyMatrix4(mtx); const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g; };
    const join = (gs) => { const out = new THREE.BufferGeometry(); for (const k of ["position", "normal", "color"]) { const n = gs.reduce((s, g) => s + g.attributes[k].array.length, 0), a = new Float32Array(n); let o = 0; for (const g of gs) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, 3)); } return out; };
    const ball = new THREE.SphereGeometry(1, few ? 8 : 10, few ? 6 : 7);
    const blob = (c, x, y, z, rx, ry, rz, tilt = 0) => paint(ball, c, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0)), new THREE.Vector3(rx, ry, rz)));
    const limb = (c, a, b, r0, r1) => { const A = V(a), B = V(b), L = A.distanceTo(B), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); return paint(new THREE.CylinderGeometry(r1, r0, L, 7, 1), c, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); };
    const W1 = 0xffffff, DK = 0x1c1611, HOOF = 0x2a241e;
    const HORSE = { hip: 3.35, legs: [[-0.52, 1.75], [0.52, 1.75], [-0.55, -1.85], [0.55, -1.85]], neckAt: [0, 4.75, 1.95], graze: 1.55, up: 0.05,
      trunk: join([blob(W1, 0, 4.15, 0, 0.92, 1.08, 2.35), blob(W1, 0, 4.3, 1.65, 0.86, 1.12, 1.05), blob(W1, 0, 4.4, -1.75, 0.98, 1.12, 1.15), blob(W1, 0, 3.55, 1.7, 0.72, 0.9, 0.8), limb(DK, [0, 5, -2.65], [0, 4.2, -3.25], 0.16, 0.26), limb(DK, [0, 4.25, -3.22], [0, 1.9, -3.3], 0.27, 0.08)]),
      neck: join([limb(W1, [0, -0.35, -0.35], [0, 2.05, 1.35], 0.78, 0.42), limb(W1, [0, -0.6, 0.1], [0, 1.6, 1.4], 0.6, 0.36), blob(W1, 0, 2.05, 1.6, 0.4, 0.52, 0.62, 0.5), limb(W1, [0, 1.95, 1.75], [0, 1.05, 2.85], 0.38, 0.25), blob(0x6b5c50, 0, 0.98, 2.9, 0.27, 0.28, 0.32), limb(W1, [-0.2, 2.4, 1.35], [-0.24, 2.95, 1.35], 0.12, 0.02), limb(W1, [0.2, 2.4, 1.35], [0.24, 2.95, 1.35], 0.12, 0.02), ...[0, 1, 2, 3, 4].map((i) => blob(DK, 0, 0.35 + i * 0.48, -0.32 + i * 0.36, 0.13, 0.46, 0.3, 0.6))]),
      leg: join([limb(W1, [0, 0.4, 0], [0, -1.35, 0.06], 0.42, 0.21), blob(W1, 0, -1.38, 0.06, 0.2, 0.22, 0.22), limb(0x57483c, [0, -1.4, 0.05], [0, -2.95, 0], 0.17, 0.13), limb(HOOF, [0, -2.95, 0.02], [0, -3.35, 0.1], 0.17, 0.25)]) };
    const COW = { hip: 2.75, legs: [[-0.7, 1.9], [0.7, 1.9], [-0.7, -2], [0.7, -2]], neckAt: [0, 4, 2.4], graze: 1.05, up: 0.12,
      trunk: join([blob(W1, 0, 3.75, 0, 1.22, 1.25, 2.75), blob(W1, 0, 3.9, 1.8, 1.08, 1.3, 1.1), blob(W1, 0, 3.95, -1.9, 1.15, 1.2, 1.15), blob(W1, 0, 2.95, 2.2, 0.5, 0.85, 0.7), limb(W1, [0, 4.8, -2.95], [0, 2.2, -3.15], 0.12, 0.07), blob(DK, 0, 1.95, -3.15, 0.16, 0.4, 0.16)]),
      neck: join([limb(W1, [0, -0.2, -0.4], [0, 0.6, 1.3], 0.95, 0.55), blob(W1, 0, 0.7, 1.7, 0.5, 0.55, 0.7, 0.5), limb(W1, [0, 0.6, 1.9], [0, -0.05, 2.75], 0.45, 0.33), blob(0x57483f, 0, -0.1, 2.8, 0.34, 0.28, 0.28), ...[-1, 1].flatMap((s) => [limb(0xe8dcc4, [s * 0.35, 1.1, 1.5], [s * 1.7, 1.25, 1.55], 0.16, 0.12), limb(0xd8c7a6, [s * 1.7, 1.25, 1.55], [s * 2.7, 1.95, 1.75], 0.12, 0.02), blob(W1, s * 0.7, 0.85, 1.4, 0.4, 0.17, 0.12)])]),
      leg: join([limb(W1, [0, 0.4, 0], [0, -1.2, 0], 0.46, 0.25), limb(W1, [0, -1.2, 0], [0, -2.4, 0], 0.23, 0.17), limb(HOOF, [0, -2.4, 0], [0, -2.75, 0.06], 0.2, 0.27)]) };
    const hide = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const shade = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const _o = new THREE.Object3D(), _n = new THREE.Object3D(), _t = new THREE.Matrix4(); _n.rotation.order = "YXZ";
    const herd = (K, list, ys = 1.25) => {
      const n = list.length, col = new THREE.Color(), im = (g, c) => { const o = new THREE.InstancedMesh(g, hide, c); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; scene.add(o); return o; }; // grounded by a soft patch of shade, not the sun's shadow map
      const trunk = im(K.trunk, n), neck = im(K.neck, n), legs = im(K.leg, n * 4), ao = new THREE.InstancedMesh(shade, mat.ao, n); ao.frustumCulled = false; scene.add(ao);
      list.forEach((a, i) => { col.set(a.c); trunk.setColorAt(i, col); neck.setColorAt(i, col); for (let k = 0; k < 4; k++) legs.setColorAt(i * 4 + k, col); a.ph = rnd() * 40; a.s = (a.s || 1) * ys; });
      return (t) => { list.forEach((a, i) => {
        const k = t + a.ph; let go = 0, down;
        if (a.loop) { const [cx, cz, rx, rz, v] = a.loop, w = v / ((rx + rz) / 2), th = k * w; a.x = cx + Math.cos(th) * rx; a.z = cz + Math.sin(th) * rz; a.r = Math.atan2(-Math.sin(th) * rx * Math.sign(w), Math.cos(th) * rz * Math.sign(w)); go = Math.abs(v); down = K.up + 0.12 + Math.sin(k * go * 0.9) * 0.05; }
        else { const q = Math.sin(k * 0.13) + 0.35 * Math.sin(k * 0.31); down = K.up + (K.graze - K.up) * Math.min(1, Math.max(0, q * 2.2 + 0.9)); if (down > 1) down += Math.sin(k * 3) * 0.03; } // heads go down to graze and come up to look around
        _o.position.set(a.x, -0.55 + (go > 5 ? Math.abs(Math.sin(k * go * 0.45)) * 0.35 : 0), a.z); _o.rotation.set(0, a.r, 0); _o.scale.setScalar(a.s); _o.updateMatrix(); trunk.setMatrixAt(i, _o.matrix);
        _n.position.fromArray(K.neckAt); _n.rotation.set(down, go ? 0 : Math.sin(k * 0.21) * 0.25, 0); _n.updateMatrix(); neck.setMatrixAt(i, _t.multiplyMatrices(_o.matrix, _n.matrix));
        for (let j = 0; j < 4; j++) { const [lx, lz] = K.legs[j]; _n.position.set(lx, K.hip, lz); _n.rotation.set(go ? Math.sin(k * go * 0.9 + (j === 0 || j === 3 ? 0 : Math.PI)) * Math.min(0.65, 0.16 + go * 0.05) : (j % 2 ? 0.06 : -0.05), 0, 0); _n.updateMatrix(); legs.setMatrixAt(i * 4 + j, _t.multiplyMatrices(_o.matrix, _n.matrix)); }
        _n.position.set(0, 0.06, 0); _n.rotation.set(0, 0, 0); _n.scale.set(4.4, 1, 8.4); _n.updateMatrix(); ao.setMatrixAt(i, _t.multiplyMatrices(_o.matrix, _n.matrix)); _n.scale.setScalar(1);
      }); for (const m of [trunk, neck, legs, ao]) m.instanceMatrix.needsUpdate = true; };
    };
    const BAY = 0x6e3d20, CHEST = 0x8f4d26, BUCK = 0xc09a5c, GREY = 0xc8c4bc, BLACK = 0x2c2521, PALO = 0xd0a565;
    const horses = [
      { loop: [-85, -231, 40, 28, 9], c: CHEST }, { loop: [-85, -231, 34, 23, 9.4], c: GREY }, { loop: [-85, -231, 47, 34, 4], c: BUCK }, // two trotting, one ridden around the rail
      { x: -72, z: -232, r: 2.2, c: BAY }, { x: -94, z: -226, r: 0.6, c: PALO }, { x: -86, z: -240, r: -1.2, c: BLACK, s: 0.95 },
      { x: 232, z: -52, r: 1.1, c: BAY }, { x: 246, z: -40, r: -2.2, c: PALO }, { x: 243, z: -52, r: 0.2, c: CHEST, s: 0.66 }, { x: 290, z: 12, r: 2.8, c: GREY }, { loop: [300, -20, 58, 42, 7], c: BLACK },
      { x: 60, z: 192, r: -0.9, c: BUCK }, { x: 76, z: 200, r: 1.7, c: BAY }];
    const LH = [0x7d3d1e, 0xb98a5a, 0x3a2a20, 0xd9cdb8, 0x94552c], cattle = [];
    for (let i = 0; i < (few ? 9 : 16); i++) cattle.push({ x: 104 + (i % 5) * 30 + rnd() * 16, z: -345 + ((i / 5) | 0) * 38 + rnd() * 20, r: rnd() * 6.3, c: LH[i % 5], s: i % 6 === 4 ? 0.6 : 1 });
    for (let i = 0; i < 6; i++) cattle.push({ x: 110 + i * 22 + rnd() * 10, z: 190 + rnd() * 50, r: rnd() * 6.3, c: LH[(i * 2) % 5] });
    cattle.push({ loop: [180, -280, 70, 60, 2.2], c: LH[0] });
    const hTick = herd(HORSE, horses), cTick = herd(COW, cattle);

    // the rider on the buckskin
    const R = person({ noVest: true, top: M(0x7f3f2a, { roughness: 0.9 }), skin: 1, pants: 0 }), felt = M(0xd9c3a0, { roughness: 0.9 });
    { const b = mesh(new THREE.CylinderGeometry(1, 1, 0.09, 18), felt, 0, 2.98, 0); b.scale.z = 1.25; const c = mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.62, 14), felt, 0, 3.26, 0); R.body.add(b, c);
      R.root.add(mesh(new RoundedBoxGeometry(1.5, 0.35, 1.9, 2, 0.15), M(0x5a3420, { roughness: 0.6 }), 0, 2.75, 0));
      R.legL.rotation.set(-0.55, 0, -0.42); R.legR.rotation.set(-0.55, 0, 0.42); R.armL.rotation.x = -0.75; R.armR.rotation.x = -0.75; R.root.scale.setScalar(1.25); scene.add(R.root); }

    // desert plants: yucca, creosote and prickly pear
    const SP = new THREE.ConeGeometry(0.5, 1, 4), yuc = still(M(0x7d8f5c, { roughness: 0.8 }), SP), stalk = still(M(0xcfc39a, { roughness: 0.9 }), CYL), creo = still(M(0x5d6a38, { roughness: 1 }), bush), pad = still(M(0x6d8a4f, { roughness: 0.8 }), ball), trunkB = still(M(0x6a5640, { roughness: 1 }), CYL);
    const open = (x, z) => !(x > -350 && x < 170 && z > -170 && z < 160) && !(z > 105 && z < 152) && !(x > -145 && x < 270 && z < -180 && z > -380) && !(x > 195 && x < 390 && z > -100 && z < 70) && !(x < -165 && x > -360 && z > 150 && z < 365) && !(x < -175 && x > -350 && z < -100 && z > -280) && !(x > 320 && x < 520 && z < -165 && z > -375);
    const own = [[-95, -118], [-118, -96], [100, -110], [-150, -62], [-105, 70], [-150, 84], [104, 76], [118, 96], [-190, 80], [-200, -20], [-128, -150], [84, -150], [180, 90], [170, -70]];
    for (let i = 0; i < (few ? 170 : 420); i++) {
      let x, z; if (i < own.length) [x, z] = own[i]; else { const a = rnd() * 6.283, r = 130 + Math.pow(rnd(), 0.7) * 760; x = Math.cos(a) * r; z = Math.sin(a) * r; if (!open(x, z)) continue; }
      const k = rnd();
      if (k < 0.34) { const h = 1 + rnd() * 3.4; trunkB.rod([x, -0.6, z], [x, h, z], 0.42); for (let j = 0; j < 14; j++) { const a = j * 0.9 + rnd(), up = -0.4 + rnd() * 2.4, l = 1.6 + rnd() * 0.7; yuc.rod([x, h, z], [x + Math.cos(a) * l, h + up, z + Math.sin(a) * l], 0.17); } if (rnd() < 0.4) { stalk.rod([x, h, z], [x + 0.3, h + 4.6, z], 0.09); stalk.box(0.9, 2, 0.9, x + 0.3, h + 4.8, z); } }
      else if (k < 0.82) { const s = 2.4 + rnd() * 2.6; creo.box(s, s * 0.75, s, x, s * 0.25 - 0.4, z, rnd() * 3).box(s * 0.7, s * 0.6, s * 0.7, x + s * 0.4, s * 0.25 - 0.3, z + s * 0.2, rnd() * 3); }
      else for (let j = 0; j < 7; j++) pad.box(0.95, 1.1, 0.24, x + (rnd() - 0.5) * 3, 0.2 + rnd() * 1.7, z + (rnd() - 0.5) * 2.4, rnd() * 3);
    }
    put(yuc); put(stalk); put(creo); put(pad); put(trunkB);

    // the mountains on the horizon
    { const N = few ? 90 : 180, RW = 7, pos = [], idx = [], col = [], c = new THREE.Color();
      const ridge = (a) => 70 + 120 * Math.pow(Math.max(0, Math.sin(a * 1.5 + 2.4)), 1.4) + 46 * Math.abs(Math.sin(a * 7.3 + 1)) + 28 * Math.abs(Math.sin(a * 17.7)) + 12 * Math.abs(Math.sin(a * 41));
      for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; for (let j = 0; j <= RW; j++) { const k = j / RW, up = k < 0.6 ? k / 0.6 : 1 - (k - 0.6) / 0.4, r = 1500 + k * 620, h = ridge(a) * Math.pow(up, 1.25) * (0.86 + 0.28 * Math.abs(Math.sin(a * 53 + j * 2.1))); pos.push(Math.cos(a) * r, h - 2, Math.sin(a) * r); c.setHSL(0.065, 0.24, 0.27 + 0.1 * up + 0.05 * Math.sin(a * 31 + j)); col.push(c.r, c.g, c.b); } }
      for (let i = 0; i < N; i++) for (let j = 0; j < RW; j++) { const a = i * (RW + 1) + j, b = a + RW + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      const o = mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide }), 0, 0, 0); scene.add(o); }

    ranchTick = (t) => {
      hTick(t); cTick(t); wheel.rotation.z = t * 0.9;
      const h = horses[2]; R.root.position.set(h.x, 2.65 + Math.sin(t * 3.6) * 0.06, h.z); R.root.rotation.y = h.r; R.root.translateZ(-0.2);
    };
  }

  function crewTick(t) {
    for (const c of crew) {
      if (!c.part.visible || !c.P.root.visible) continue;
      const { P } = c, k = t + c.phase;
      let legs = 0, armL = 0, armR = 0, bend = 0, armRz = 0;
      if (c.b) {
        const dx = c.b[0] - c.a[0], dz = c.b[1] - c.a[1], len = Math.hypot(dx, dz);
        const u = (k * c.speed) / len, f = u % 2, back = f > 1, sRaw = back ? 2 - f : f;
        const s = Math.min(1, Math.max(0, (sRaw - 0.04) / 0.92));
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
      else if (c.act === "sit") { armL = -1.25 + Math.sin(k * 9) * 0.04; armR = -1.25 - Math.sin(k * 8) * 0.04; }
      P.legL.rotation.x = legs; P.legR.rotation.x = -legs;
      P.armL.rotation.x = armL; P.armR.rotation.x = armR;
      P.armR.rotation.z = -armRz;
      P.body.rotation.x = bend;
      if (c.act === "sit") { P.legL.rotation.x = P.legR.rotation.x = -1.5; P.root.position.y = c.base - 1.55; }
      else if (bend > 0.3) { P.legL.rotation.x = P.legR.rotation.x = -0.35 * bend; P.root.position.y = c.base - 0.35 * bend; }
      else if (!c.rising) P.root.position.y = c.base;
    }
  }

  /* ---------- running the schedule ---------- */
  let stage = +(document.documentElement.dataset.stage || 0);
  const nowS = () => performance.now() / 1000;
  let stageAt = nowS(), doneSent = false;
  const placed = { 2: false, 3: false, 4: false, 5: false }, placedAt = { 2: 0, 3: 0, 4: 0, 5: 0 };
  const craneStage = (s) => craneEnd[s] > 0;
  const OUT_S = 0.45;
  const taskEl = document.getElementById("task-now");
  let taskText = "";
  const setTask = (txt, done = false) => {
    if (!taskEl || txt === taskText) return;
    taskText = txt; taskEl.textContent = txt; taskEl.classList.toggle("done", done);
  };
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  // pose one instance at progress e
  const poseInst = (b, i, e, off) => {
    if (e <= 0) { b.im.setMatrixAt(i, ZERO); return; }
    _p.fromArray(b.pos, i * 3); _q.fromArray(b.quat, i * 4); _s.fromArray(b.scl, i * 3);
    const m = b.mode[i];
    if (e < 1) {
      if (m === 0) _p.y += 6 * (1 - easeInOut(e));
      else if (m === 1) _p.y -= 1.5 * (1 - easeOut(e));
      else if (m >= 2 && m <= 4) {
        const ax = m === 2 ? 1 : m === 3 ? 0 : 2, k = easeOut(e), L = _s.getComponent(ax);
        _a.copy(AX[ax]).applyQuaternion(_q);
        _p.addScaledVector(_a, -L * (1 - k) / 2);
        _s.setComponent(ax, Math.max(0.0001, L * k));
      } else if (m === 5) _s.multiplyScalar(Math.max(0.0001, easeOut(e)));
      else if (m === 6 && off) _p.addScaledVector(off, 1 - easeInOut(e));
    }
    _m.compose(_p, _q, _s);
    b.im.setMatrixAt(i, _m);
  };
  const poseObj = (r, e, off) => {
    const o = r.o;
    o.visible = e > 0;
    if (e <= 0) return;
    o.position.copy(r.base); o.scale.copy(r.bs);
    if (e >= 1) { if (r.plane) r.plane.constant = 1e6; return; }
    const m = r.mode;
    if (m === 0) o.position.y += 6 * (1 - easeInOut(e));
    else if (m === 1) o.position.y -= 1.5 * (1 - easeOut(e));
    else if (m === 2) { const k = easeOut(e); o.scale.y = r.bs.y * Math.max(0.0001, k); o.position.y = r.base.y + r.minY * r.bs.y * (1 - k); }
    else if (m === 5) o.scale.multiplyScalar(Math.max(0.0001, easeOut(e)));
    else if (m === 6 && off) o.position.addScaledVector(off, 1 - easeInOut(e));
    else if (m === 7 && r.plane) { // panels go on from one end of the wall to the other
      const run = o.userData.run;
      r.plane.normal.set(-run.dx, 0, -run.dz);
      r.plane.constant = run.dx * run.ax + run.dz * run.az + e * run.len + 0.01;
    }
  };

  function tickParts(t, dt) {
    const grown = growNow;
    for (const p of parts) {
      const on = p.stage <= stage && stage < p.until && (!p.crane || placed[p.stage]) && !(p.cut && cutaway) && (!p.place || p.place === "world" || (p.place === "shell" ? place !== "shop" : p.place === place)) && (!p.win || grown < p.win[2]);
      let local;
      if (!on) local = -Infinity;
      else if (p.win) local = grown < p.win[0] ? -1 : Math.min(1, (grown - p.win[0]) / (p.win[1] - p.win[0])) * (p.span + 0.02);
      else if (p.place) local = p.place === "shop" ? growNow * (p.span + 0.02) : Infinity;
      else if (p.stage < stage) local = Infinity;
      else local = t - (p.crane ? placedAt[p.stage] : stageAt) - p.start;
      const key = !on ? "off" : local === Infinity || local > p.span ? "full" : "";
      if (key && p.doneKey === key) continue;
      if (p.label && on && p.stage === stage && local >= 0 && local < p.span && !p.told) { p.told = true; setTask(p.label); }
      let any = false, settled = true;
      for (const b of p.batches) {
        let dirty = false;
        const n = b.prog.length;
        for (let i = 0; i < n; i++) {
          const goal = local >= b.t[i] ? 1 : 0;
          let pr = b.prog[i];
          if (pr !== goal) {
            pr = goal > pr ? Math.min(1, pr + dt / b.d[i]) : Math.max(0, pr - dt / OUT_S);
            b.prog[i] = pr; poseInst(b, i, pr, p.off); dirty = true;
            if (pr !== goal) settled = false;
          }
          if (pr > 0) any = true;
        }
        if (dirty) b.im.instanceMatrix.needsUpdate = true;
      }
      for (const r of p.objs) {
        const goal = local >= r.t ? 1 : 0;
        if (r.prog !== goal) {
          r.prog = goal > r.prog ? Math.min(1, r.prog + dt / r.d) : Math.max(0, r.prog - dt / OUT_S);
          poseObj(r, r.prog, p.off);
          if (r.prog !== goal) settled = false;
        }
        if (r.prog > 0) any = true;
      }
      p.g.visible = any;
      p.doneKey = settled ? key : "";
    }
    // the step is done when its schedule has run and the crane (if any) has set its piece
    if (!doneSent) {
      const local = t - stageAt;
      const craneOk = !craneStage(stage) || (placed[stage] && t - placedAt[stage] >= craneEnd[stage]);
      if (local >= stageEnd[stage] && craneOk) {
        doneSent = true;
        setTask(stage >= 6 ? "Project complete. Keys handed over." : "Step complete", true);
        document.dispatchEvent(new CustomEvent("wgc:stage-done", { detail: stage }));
      }
    }
  }
  document.addEventListener("wgc:stage", (e) => {
    stage = e.detail; stageAt = nowS(); doneSent = false;
    for (const p of parts) { p.told = false; p.doneKey = ""; }
    setTask("");
    wake();
  });

  /* ---------- camera & controls ---------- */
  const FRAME = [[0.9, 2], [0.8, 2], [0.98, 16], [0.95, 14], [0.9, 12], [0.86, 12], [1.0, 8]];
  const HOME = 0.6;
  let az = HOME, pol = 1.17, userAt = -1e9, dragging = false, lastX = 0, lastY = 0, spin = 0;
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const target = new THREE.Vector3(0, 6, 18), tGoal = new THREE.Vector3();
  let rMul = FRAME[0][0];
  const el = renderer.domElement;
  let zoom = 1, zoomGoal = 1;
  const ZMIN = 0.45, ZMAX = 1.6;
  let cutaway = false; // true = roof lifted off ("Look inside")
  let uAz = 0, uPol = 0; // how far the visitor has turned away from the view the page set
  const zMin = () => (view?.world ? 0.5 : cutaway ? 0.18 : exploring ? 0.32 : ZMIN); // with the roof on, stop before the camera goes through it
  const SCROLL_IN = 0.46; // how close the page scroll brings the camera (window.wgcZoom 0-1, set by scenes.js)
  const zoomNow = () => Math.max(Math.min(zMin(), zoomGoal), zoomGoal * (1 - (1 - SCROLL_IN) * (window.wgcZoom || 0)));
  const zoomBy = (f) => { zoomGoal = Math.min(ZMAX, Math.max(zMin(), zoomGoal * f)); userAt = performance.now(); host.closest(".hero")?.classList.add("touched"); wake(); };
  document.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => zoomBy(+b.dataset.zoom > 0 ? 0.8 : 1.25)));
  // Explore mode: like a game controller toggle. On: the scroll wheel zooms and a finger drags freely.
  // Off: scrolling moves the page (Ctrl/⌘ + scroll, pinch and the +/− buttons still zoom).
  let exploring = false; // the roof stays on; "Look inside" lifts it off
  const exBtn = document.getElementById("explore"), heroEl = host.closest(".hero");
  const inBtn = document.getElementById("inside");
  const setInside = (on) => { cutaway = on; for (const q of parts) if (q.cut) q.doneKey = ""; zoomGoal = Math.max(zoomGoal, zMin()); wake(); if (inBtn) { inBtn.setAttribute("aria-pressed", String(on)); inBtn.textContent = on ? "Put roof back" : "Look inside"; } };
  inBtn?.addEventListener("click", () => setInside(!cutaway));
  const setExplore = (on) => { exploring = on; setInside(false); exBtn?.setAttribute("aria-pressed", String(on)); heroEl?.classList.toggle("exploring", on); if (on) heroEl?.classList.add("touched"); };
  exBtn?.addEventListener("click", () => setExplore(!exploring));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && exploring) setExplore(false); });
  el.addEventListener("wheel", (e) => { if (!exploring && !e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(Math.exp(e.deltaY * 0.0025)); }, { passive: false });
  const touches = new Map();
  let pinch0 = 0, pinchZoom = 1;
  const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  el.addEventListener("pointerdown", (e) => {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { pinch0 = spread(); pinchZoom = zoomGoal; dragging = false; return; }
    downX = e.clientX; downY = e.clientY; downAt = performance.now(); tip(null);
    dragging = true; lastX = e.clientX; lastY = e.clientY; el.setPointerCapture(e.pointerId); host.classList.add("grab");
    host.closest(".hero")?.classList.add("touched");
  });
  el.addEventListener("pointermove", (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && pinch0) { zoomGoal = Math.min(ZMAX, Math.max(zMin(), pinchZoom * pinch0 / spread())); userAt = performance.now(); wake(); return; }
    if (!dragging) { if (e.pointerType === "mouse") hover(e); return; }
    if (view?.world) {
      const far = inside(place) ? 1 : 9; uAz = Math.min(far, Math.max(-far, uAz - (e.clientX - lastX) * 0.007)); uPol = Math.min(1.42 - view.pol, Math.max(0.5 - view.pol, uPol - (e.clientY - lastY) * 0.004));
      lastX = e.clientX; lastY = e.clientY; wake(); return;
    }
    az -= (e.clientX - lastX) * 0.007;
    pol = Math.min(1.36, Math.max(0.6, pol - (e.clientY - lastY) * 0.004));
    lastX = e.clientX; lastY = e.clientY; userAt = performance.now(); wake();
  });
  const up = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0; dragging = false; host.classList.remove("grab"); };
  el.addEventListener("pointerup", (e) => {
    const tap = dragging && touches.size === 1 && Math.hypot(e.clientX - downX, e.clientY - downY) < 8 && performance.now() - downAt < 600;
    up(e);
    const id = tap && pick(e.clientX, e.clientY);
    if (id) document.dispatchEvent(new CustomEvent("wgc:pick", { detail: id }));
  });
  el.addEventListener("pointerleave", () => tip(null));

  /* ---------- what is under the pointer ----------
     Answers with an id world.js knows: "infra", "structure:2", "room:6", "shop:1". Outside, simple boxes stand in for each
     place. In the shop and the dig the nearest named spot wins. In the room each surface knows its trade, and a wall knows
     what is behind it: picking the same wall again goes one layer deeper. */
  let downX = 0, downY = 0, downAt = 0, hoverAt = 0;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hitP = new THREE.Vector3(), zoneBox = new THREE.Box3();
  const hitBox = (b, ox = 0) => { zoneBox.min.set(b[0] + ox, b[2], b[4]); zoneBox.max.set(b[1] + ox, b[3], b[5]); return ray.ray.intersectBox(zoneBox, hitP) ? hitP.distanceTo(ray.ray.origin) : Infinity; };
  const LAYERS = [7, 5, 4, 0], WET = [6, 5, 4, 0];
  // x0, x1, y0, y1, z0, z1, trade (or its layers from the outside in), first and last stage of the room it is there for
  const ROOM = [
    [-16, 16, 11.2, 13.8, -11, -8.4, [3], 3], [-13.2, -10.8, 9, 11.2, -11, -9.6, [3], 3], [0.8, 3.2, 9, 11.2, -11, -9.6, [3], 3], [12.2, 14.6, 9, 11.2, -11, -9.6, [3], 3],
    [-1.8, 3.6, 6, 9, -11, -8.9, [9], 9], [11.3, 15.5, 6, 9, -11, -8.9, [9], 9], [-1.5, 13.8, 0, 3.6, -11, -8, [9], 9], [-1.5, 1.6, 0, 6.6, -4.7, -1.8, [9], 9], [4.2, 11.8, 0, 3.4, 0.2, 7, [9], 9], [12.8, 16, 0, 5, 6, 9.2, [9], 9], [-15, -7, 1.9, 4.4, -11, -8.1, [9], 9],
    [-5.8, -3.4, 0, 3.6, -11, -7.7, [1], 9], [-14.4, -7.6, 7.6, 8.4, -11, -10, [2], 9], [-1.7, -1.2, 8.3, 9, -3.5, 0.3, [2], 9],
    [-16.6, -15.2, 3.7, 7.5, 6, 8, [2], 2, 4], [-15.5, 12.2, 0.7, 4.1, -11.4, -10.3, [1], 1, 3],
    [-15.6, -2.5, -0.4, 0.25, -10.6, 11, [6], 6], [-1.6, 16, -0.4, 0.25, -10.6, 11, [8], 8],
    [-16.4, -15.5, 0, 7.6, -11, 1, WET, 0], [-16.4, -15.5, 7.6, 11.1, -11, 1, LAYERS, 0], [-16.4, -15.5, 0, 11.1, 1, 11, LAYERS, 0], [-16, -2, 0, 7.6, -11.4, -10.5, WET, 0], [-16, -2, 7.6, 11.1, -11.4, -10.5, LAYERS, 0], [-2, 16, 0, 11.1, -11.4, -10.5, LAYERS, 0], [-2.5, -1.5, 0, 11.1, -11, 1.4, LAYERS, 0],
  ];
  const spotAt = (px, py, r) => { // the nearest named spot of this scene on the screen
    let best = null, bd = r;
    for (const q of view?.spots || []) { hitP.fromArray(q.p).project(camera); const d = Math.hypot((hitP.x + 1) / 2 * host.clientWidth - px, (1 - hitP.y) / 2 * host.clientHeight - py); if (d < bd) { bd = d; best = q.id; } }
    return best;
  };
  const pick = (cx, cy) => {
    const r = el.getBoundingClientRect(), px = cx - r.left, py = cy - r.top;
    ndc.set(px / r.width * 2 - 1, 1 - py / r.height * 2); ray.setFromCamera(ndc, camera);
    if (place === "room") {
      const cur = view.trade ?? 9; let best = null, bd = Infinity;
      for (const z of ROOM) { if (cur < z[7] || cur > (z[8] ?? 9)) continue; const d = hitBox(z, SX) - (z[6].length > 1 ? 0 : 0.05); if (d < bd) { bd = d; best = z[6]; } }
      if (!best) return null;
      let k = best.findIndex((n) => n <= cur); if (k < 0) return null;
      if (best[k] === view.trade && best.length > 1) { if (best[k + 1] === undefined) return "room"; k++; } // past the framing: the finished room again
      return "room:" + best[k];
    }
    if (place === "office") { // whichever small room the pointer is over
      let best = null, bd = Infinity; OFFICE.forEach(([a, b], i) => { const d = hitBox([a - 6, a + 6, 0, i < 4 ? 8.6 : 4.4, b - 6, b + 6], SX); if (d < bd) { bd = d; best = i; } });
      return best === null ? null : "office:" + best;
    }
    const near = view?.world && spotAt(px, py, Math.min(150, r.width * 0.16)); if (near) return near;
    const up = [0, 4, 20, 30, 31, 32, 32][stage] || 0, all = [["shop", hitBox([SHOP.x - 37, SHOP.x + 37, 0, 24, SHOP.z - 24, SHOP.z + 24])], ["infra", hitBox([-182, -99, -1, 10, -36, 48])]];
    if (up) { const d = hitBox([-46, 46, 0, up, -29, 40]); if (d < Infinity) all.push([stage === 1 ? "structure:0" : stage === 2 ? "structure:1" : stage >= 3 && hitP.y > up - 0.1 && hitP.z < 27 ? "structure:2" : "office", d]); }
    { const d = hitBox([-75, 75, -1, 0.1, -50, 112]); if (d < Infinity) all.push(["infra", d + 1]); } // the ground around the job
    all.sort((a, b) => a[1] - b[1]);
    return all[0][1] < Infinity ? all[0][0] : null;
  };
  // a mouse gets a pointer and the name of what it is over
  const tipEl = Object.assign(document.createElement("div"), { className: "tip3d", ariaHidden: "true" }); host.after(tipEl);
  const tip = (txt, e) => {
    tipEl.classList.toggle("on", !!txt); host.classList.toggle("can-go", !!txt);
    if (txt) { tipEl.textContent = txt; const r = el.getBoundingClientRect(); tipEl.style.transform = `translate(${Math.min(r.width - 190, e.clientX - r.left + 16)}px,${e.clientY - heroEl.getBoundingClientRect().top + 18}px)`; }
  };
  const hover = (e) => { const n = performance.now(); if (n - hoverAt < 40) return; hoverAt = n; const id = pick(e.clientX, e.clientY); tip(id && window.wgcName ? window.wgcName(id) : null, e); };
  // name pins over the places: they follow the camera, and wait at the edge when their place is off to the side
  const pinTick = () => {
    const pins = window.wgcPins; if (!pins?.length) return;
    const w = host.clientWidth, h = host.clientHeight, phone = w <= 640, gone = Math.max(0, ((window.wgcLeave || 0) - 0.6) / 0.4); // once the words have faded, the names may use the whole width
   
    const x0 = phone ? 8 : w > 900 ? 16 + (w * 0.47 - 16) * (1 - gone) : 16, y0 = phone ? 108 : 112, y1 = phone ? Math.max(innerHeight * 0.6, 360) - 96 : h - 250, used = [];
    for (const q of pins) {
      hitP.fromArray(q.p).project(camera); q.w ||= q.el.offsetWidth;
      const rx = (hitP.x + 1) / 2 * w, ry = (1 - hitP.y) / 2 * h, X = Math.min(w - q.w / 2 - 12, Math.max(x0 + q.w / 2, rx)); let Y = Math.min(y1, Math.max(y0, ry));
      for (const u of used) if (Math.abs(u[0] - X) < (u[2] + q.w) / 2 + 6 && Math.abs(u[1] - Y) < 40) Y = u[1] + (Y >= u[1] || u[1] - 40 < y0 ? 40 : -40);
      used.push([X, Y, q.w]);
      const side = rx < X - 4 ? "l" : rx > X + 4 ? "r" : ""; if (q.side !== side) { q.side = side; q.el.dataset.side = side; }
      q.el.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px) translate(-50%,-100%)`;
    }
  };
  el.addEventListener("pointercancel", up);

  // High quality draws through a post-process chain: scene (4x MSAA) -> ground-truth ambient occlusion -> tone map
  let composer = null;
  const buildComposer = () => {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    const ao = new GTAOPass(scene, camera, 1, 1);
    ao.updateGtaoMaterial({ radius: 3.5, distanceExponent: 1.4, thickness: 2.5, scale: 1.1, samples: 16, distanceFallOff: 1 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 16 });
    ao.blendIntensity = 0.9;
    composer.addPass(ao);
    composer.addPass(new OutputPass());
    composer.addPass(new ShaderPass({ // a camera's touch: gentle vignette and a whisper of grain
      uniforms: { tDiffuse: { value: null } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() { vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; c.rgb *= 1.0 - 0.55 * dot(d, d); c.rgb += (h(vUv * 917.0) - 0.5) * 0.01; gl_FragColor = c; }`,
    }));
  };
  // resolution: sharp on every screen, but capped in total pixels so big or high-DPI screens stay smooth
  let quality = 1, shift = 0;
  let lift = 0, offX = 0, offY = 0; // where the building sits on the screen: to the right of the opening words, or centred above a caption
  let view = null;
  const frameUp = () => { const w = host.clientWidth, h = host.clientHeight; camera.setViewOffset(w, h, -w * offX, h * offY, w, h); camera.updateProjectionMatrix(); };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const budget = iOS ? (small ? 1.1e6 : 2.6e6) : small ? 1.9e6 : HQ ? 3.4e6 : 4.2e6;
    const ratio = Math.min(devicePixelRatio || 1, iOS ? 1.75 : 2, Math.sqrt(budget / (w * h))) * quality;
    renderer.setPixelRatio(Math.max(0.7, ratio));
    renderer.setSize(w, h, false);
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
    camera.aspect = w / h;
    // a phone-tall canvas behind the whole page: same size building as before, held in the upper part of the screen
    const tall = w / h < 0.62;
    camera.fov = tall ? 2 * Math.atan(Math.tan(Math.PI / 12) * 0.8 / (w / h)) * 180 / Math.PI : 30;
    shift = w > 900 && w / h > 1.25 ? 0.19 : 0;
    lift = tall ? 0.2 : 0;
    offX = view?.mid ? 0 : shift; offY = view?.mid ? Math.max(lift, 0.1) : lift;
    frameUp();
  };
  // only rebuild the drawing surface when the box really changes size (iPhone fires resizes while scrolling)
  let lastW = 0, lastH = 0;
  new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (w === lastW && h === lastH) return; lastW = w; lastH = h; resize(); wake(); }).observe(host);
  resize();

  let lost = false, running = false, visible = false, last = performance.now(), dtAvg = 1 / 60;
  // if a device can't keep up, step the resolution down a little, then drop shadows, before dropping frames
  let slowT = 0, cap = 1 / 60, capSeen = 0, warm = 0;
  const adapt = (raw) => {
    if (raw <= 0) return;
    warm += raw;
    // the screen's own pace: the fastest frames seen lately (60, 120, or 30 in Low Power Mode)
    if (raw < cap * 0.9 || (capSeen += raw) > 3) { cap = raw < cap * 0.9 ? Math.max(1 / 125, raw) : Math.min(1 / 28, cap * 1.25); capSeen = 0; }
    if (warm < 3) return; // skip the first seconds while everything loads
    if (raw > Math.max(cap * 1.6, 0.024)) slowT += raw; else slowT = Math.max(0, slowT - raw * 0.5);
    if (slowT < 2) return;
    slowT = 0;
    if (HQ && !qPref) { setQuality(false); return; } // too slow for High: step down to Low first (not remembered)
    if (quality > 0.7) { quality -= 0.1; resize(); } // shadows stay on: switching them off recompiles every material (a visible stall)
  };
  let covered = false; // a solid section is over the whole screen: nothing to draw
  const wake = () => { if (visible && !covered && !running && !lost) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; wake(); }).observe(host);

  /* ---------- crane: follows the schedule ---------- */
  const ang = (q) => Math.atan2(-(q.z - CR.z), q.x - CR.x);
  const rad = (q) => Math.hypot(q.x - CR.x, q.z - CR.z);
  const angD = (a, b) => { const d = b - a; return Math.atan2(Math.sin(d), Math.cos(d)); };
  const ease = easeInOut;
  const CRANE_TASK = { 2: "Crane lifting the last roof joists", 3: "Crane lifting a rooftop unit", 4: "Crane lifting the back-wall panels", 5: "Crane lifting the storefront glass" };
  const bottomOf = (n) => (n ? loads[n].userData.bottom : -2);
  const READY_LIFT = 4;
  const pose = { th: 0, r: 0, hy: 0 };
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
    let k = carry, qt = 0;
    const push = (to, dur, end) => { const d = Math.max(0.01, dur); queue.push({ to: { ...to }, dur: d, end }); qt += d; Object.assign(c, to); };
    const moveTo = (th, r, hy) => {
      const clearHy = CLEAR - bottomOf(k);
      if (Math.abs(angD(c.th, th)) > 0.02 || Math.abs(c.r - r) > 1) {
        if (c.hy < clearHy - 0.2) push({ th: c.th, r: c.r, hy: clearHy }, 0.9 + (clearHy - c.hy) / 14);
        push({ th, r, hy: Math.max(c.hy, clearHy) }, 1.4 + Math.abs(angD(c.th, th)) * 2.8 + Math.abs(c.r - r) * 0.02);
      }
      if (Math.abs(c.hy - hy) > 0.1) push({ th, r, hy }, 0.8 + Math.abs(c.hy - hy) / 14);
    };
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
      // wait at the yard until the rest of the step is nearly done, so the crane's piece is the last one in
      const at = queue.length, qBefore = qt;
      moveTo(ang(d), rad(d), d.y - bottomOf(n));
      const travel = qt - qBefore;
      const hold = Math.max(0, stageEnd[n] - travel - (nowS() - stageAt) - qBefore);
      queue.splice(at, 0, { to: { ...pose, ...(at ? queue[at - 1].to : {}) }, dur: Math.max(0.01, hold), end: () => setTask(CRANE_TASK[n]) });
      qt += hold;
      push({ ...c }, 1.0, () => {
        carry = null; placed[n] = true; placedAt[n] = nowS();
        for (const p of parts) if (p.crane && p.stage === n) { p.doneKey = ""; p.told = false; }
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
    else moveTo(c.th, 22, 56);
  }
  document.addEventListener("wgc:stage", (e) => {
    for (const n of [2, 3, 4, 5]) placed[n] = n < e.detail;
    plan();
  });
  plan();

  function craneTick(dt, t) {
    if (!jib.visible) { if (queue.length || seg || carry !== 2) { resetCrane(); if (stage >= 1 && stage <= 5) plan(); } return; }
    if (!seg && queue.length) { const q = queue.shift(); seg = { ...q, from: { ...pose }, k: 0 }; }
    if (seg) {
      seg.k = Math.min(1, seg.k + dt / seg.dur);
      const e = ease(seg.k);
      pose.th = seg.from.th + angD(seg.from.th, seg.to.th) * e;
      pose.r = seg.from.r + (seg.to.r - seg.from.r) * e;
      pose.hy = seg.from.hy + (seg.to.hy - seg.from.hy) * e;
      if (seg.k >= 1) { const end = seg.end; seg = null; if (end) end(); }
    }
    jib.rotation.y = pose.th;
    trolley.position.x = pose.r;
    rig.position.y = pose.hy - HOOK_Y;
    rig.rotation.y = -pose.th;
    for (const n in loads) loads[n].visible = +n === carry;
    const pa = cable.geometry.attributes.position; pa.setY(1, rig.position.y + 1.1); pa.setY(3, rig.position.y + 1.1); pa.needsUpdate = true;
    const w = dt > 0 ? angD(prevTh, pose.th) / dt : 0;
    prevTh = pose.th;
    swayV += (w - swayV) * Math.min(1, dt * 2.5);
    rig.rotation.x = Math.max(-0.08, Math.min(0.08, swayV * 0.25)) * (1 + 0.15 * Math.sin(t * 1.6));
  }

  /* ---------- the frame ---------- */
  const draw = () => (HQ && composer ? composer.render() : renderer.render(scene, camera));
  const qBtn = document.getElementById("q3d");
  const setQuality = (hq, save) => {
    HQ = hq;
    if (save) { qPref = hq ? "high" : "low"; try { localStorage.setItem("wgc3dq", qPref); } catch {} }
    if (hq && !composer) buildComposer();
    renderer.setClearColor(0xb9c2ca, 1); // opaque: the sky is drawn behind the building
    const sm = iOS ? 1024 : hq ? 4096 : 1024;
    if (sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    loadSets(hq);
    qBtn?.setAttribute("aria-pressed", String(hq));
    if (qBtn) qBtn.title = hq ? "High quality (click for faster)" : "Fast mode (click for high quality)";
    resize(); wake();
  };
  qBtn?.addEventListener("click", () => setQuality(!HQ, true));
  setQuality(HQ);
  /* ---------- the page points the camera (scenes.js) ----------
     wgc:view → null: back to the visitor's own view; { off }: covered, stop drawing;
     { t, r, az, pol, drift, cut }: look at t from this direction; cut lifts the roof off;
     place: "dig", "shop" (opens it up), "office" or "room" (t is measured from its centre); grow: how much of it is built, 0-1; "office": the rooms inside the building;
     panel: the words are in the panel on the right, so keep the subject on the left;
     world: the visitor went there, so they can turn and zoom; spots: named points in it; trade: the one on show in the room;
     live: the scroll is turning the building, so follow it closely; mood: 0 day, 1 night; mid: centred above a caption.
     window.wgcZoom (0-1): how far the scroll has zoomed in; window.wgcLeave (0-1): how far the opening words have cleared the way. */
  let drift = 0, polBack = null, liveFor = 0;
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const inside = (n) => n === "room" || n === "office";
  const offsetOf = (n) => (inside(n) ? SX : 0); // the rooms are measured from their own centre
  const setView = (v) => {
    const was = covered; covered = !!(v && v.off);
    if (covered) return;
    const snap = !!window.wgcSnap; window.wgcSnap = false; // arrive at once (behind a fade, or for visitors who asked for less motion)
    if (v && !view) { polBack = polBack ?? pol; if (exploring) setExplore(false); drift = 0; }
    if (!v && view && cutaway) setInside(false);
    if (v && !!v.cut !== cutaway) { cutaway = !!v.cut; for (const q of parts) if (q.cut) q.doneKey = ""; }
    if (v?.key !== view?.key) { drift = 0; if (v?.world || view?.world) { uAz = uPol = 0; zoomGoal = 1; } }
    if (v && v.finished !== undefined && !doneSent) { // this step is already built when the section arrives
      stageAt = nowS() - 1e4; for (const n of [2, 3, 4, 5]) { placed[n] = n <= stage; placedAt[n] = nowS() - 1e4; }
    }
    const next = v?.place || "";
    if (next !== place) {
      const near = inside(next);
      if (near !== inside(place)) { // a room needs a tighter, finer shadow than a building
        const k = near ? 34 : 120; Object.assign(sun.shadow.camera, { left: -k, right: k, top: k, bottom: -k }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = near ? 0.12 : 0.45;
      }
      place = next; growNow = snap && REDUCED ? 1 : 0.1;
    }
    view = v; tip(null);
    if (snap) {
      const [m, ty] = FRAME[Math.min(stage, 6)];
      if (v) { az = v.az; pol = v.pol; rMul = v.r; target.set(v.t[0] + offsetOf(v.place), v.t[1], v.t[2]); }
      else { az = HOME; pol = polBack ?? pol; polBack = null; rMul = m; target.set(0, ty, 14); }
      zoom = zoomNow(); spin = 0;
    }
    if (was || v || snap) wake();
  };
  document.addEventListener("wgc:view", (e) => setView(e.detail));
  setView(window.wgcView ?? null);
  function frame(now) {
    const raw = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    dtAvg = dtAvg * 0.8 + raw * 0.2;
    const dt = Math.min(0.05, dtAvg);
    adapt(raw);
    const t = now / 1000;
    tickParts(t, dt);
    craneTick(dt, t);
    crewTick(t);
    moversTick(dt);
    { const goal = view?.grow ?? 1; growNow += Math.max(-dt * 0.8, Math.min(dt * 0.4, goal - growNow)); }
    if (place === "shop") shopTick(t, dt);
    digTick(t); ranchTick(t);
    // the sun's shadow window follows what is on show
    const near10 = (v) => Math.round(v / 10) * 10, sx = inside(place) ? SX : Math.max(-140, Math.min(40, near10(target.x))), sz = inside(place) ? 0 : Math.max(-130, Math.min(0, near10(target.z)));
    if (sx !== sun.target.position.x || sz !== sun.target.position.z) { sun.position.x += sx - sun.target.position.x; sun.position.z += sz - sun.target.position.z; sun.target.position.set(sx, 0, sz); sun.target.updateMatrixWorld(); }
    if (drum) drum.rotation.y += dt * 1.6;
    if (boom && excavator.visible) boom.rotation.x = Math.sin(t * 0.8) * 0.18 - 0.05;
    const lit = stage >= 6 ? 1 : 0;
    mat.glass.emissiveIntensity = damp(mat.glass.emissiveIntensity, lit * 0.5, 2.5, dt);
    mat.lamp.emissiveIntensity = damp(mat.lamp.emissiveIntensity, stage >= 5 ? 1.4 + mood * 2 : 0, 2.5, dt);
    // after dark, before the building has its own lights, the same lamp works as the crew's floodlight inside the frame
    const flood = mood > 0.3 && (stage < 5 || place === "shop" || place === "room");
    glowLight.position.set(place === "shop" ? SHOP.x : offsetOf(place), place === "room" ? 13 : flood ? 24 : 13, place === "shop" ? SHOP.z : flood ? 4 : Z + 5); glowLight.distance = flood ? 130 : 60;
    glowLight.intensity = damp(glowLight.intensity, flood ? (place === "room" ? 420 : place === "shop" ? 1100 : 2600) * mood : lit * (140 + mood * 300), flood ? 7 : 2.5, dt);

    const [m, ty] = FRAME[Math.min(stage, 6)], pace = !view ? 0.7 : view.live ? Math.min(9, 2.4 + (liveFor += dt) * 5) : 2.6;
    if (!view?.live) liveFor = 0;
    rMul = damp(rMul, view ? view.r : m, pace, dt);
    if (view) tGoal.set(view.t[0] + offsetOf(view.place), view.t[1], view.t[2]); else tGoal.set(0, ty, 14);
    target.x = damp(target.x, tGoal.x, pace, dt); target.y = damp(target.y, tGoal.y, pace, dt); target.z = damp(target.z, tGoal.z, pace, dt);
    if (view) { // the page is telling a story: fly to its viewpoint, by the short way round
      drift += dt * (view.drift || 0);
      const k = view.world && dragging ? 14 : pace; az += angD(az, view.az + drift + uAz) * (1 - Math.exp(-k * dt)); pol = damp(pol, view.pol + uPol, k, dt); spin = 0;
    } else {
      if (polBack !== null) { pol = damp(pol, polBack, 2, dt); if (dragging || Math.abs(pol - polBack) < 0.004) polBack = null; }
      spin = damp(spin, !dragging && now - userAt > 2500 ? 0.045 : 0, 1.2, dt);
      az += spin * dt;
    }
    const base = camera.aspect < 0.8 ? 430 : camera.aspect < 1.25 ? 380 : 345;
    const moodGoal = view?.mood || 0;
    if (mood !== moodGoal) setMood(Math.abs(mood - moodGoal) < 0.002 ? moodGoal : damp(mood, moodGoal, 7, dt));
    const gx = view?.mid ? 0 : view?.panel ? (host.clientWidth > 900 ? -0.23 : 0) : shift * (1 - (window.wgcLeave || 0)), gy = view?.mid ? Math.max(lift, 0.1) : lift;
    if (Math.abs(gx - offX) + Math.abs(gy - offY) > 2e-4) { offX = damp(offX, gx, view ? 4 : 9, dt); offY = damp(offY, gy, 4, dt); frameUp(); }
    zoom = damp(zoom, zoomNow(), 7, dt);
    const r = base * rMul * zoom;
    camera.position.set(target.x + r * Math.sin(pol) * Math.sin(az), target.y + r * Math.cos(pol), target.z + r * Math.sin(pol) * Math.cos(az));
    camera.lookAt(target);
    camera.updateMatrixWorld();
    pinTick();
    draw();

    if (visible && !covered && !document.hidden && !lost) requestAnimationFrame(frame);
    else running = false;
  }
  document.addEventListener("visibilitychange", wake);

  // iPhone Safari drops the graphics context when memory runs short or the tab sleeps: stop drawing, show the
  // photo, and bring the 3D back when the browser hands the context back (three.js re-uploads everything)
  el.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; host.classList.add("ctx-lost"); });
  el.addEventListener("webglcontextrestored", () => { lost = false; host.classList.remove("ctx-lost"); resize(); wake(); });

  // compile every shader up front (all pieces shown once) so the first appearance of anything doesn't hitch
  for (const p of parts) { p.g.visible = true; for (const r of p.objs) r.o.visible = true; }
  try { renderer.compile(scene, camera); } catch {}
  { // and draw it all once, so every piece is already on the graphics card when the camera jumps between steps
    const culled = []; scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    camera.position.set(200, 150, 260); camera.lookAt(0, 10, 0);
    try { draw(); } catch {}
    for (const o of culled) o.frustumCulled = true;
  }
  for (const p of parts) { p.g.visible = false; for (const r of p.objs) r.o.visible = false; }
  host.classList.add("ready");
  document.documentElement.dataset.sim = "on";

  // ?bench: test hook for before/after pictures and timing (jump to a finished step, time frames without waiting)
  if (/[?&]bench\b/.test(location.search)) window.__wgc = {
    renderer, scene, camera, movers,
    show(s = 6, a = HOME, p = 1.08, z = 1) {
      document.dispatchEvent(new CustomEvent("wgc:stage", { detail: s }));
      stageAt = nowS() - 1e4; for (const n of [2, 3, 4, 5]) { placed[n] = n <= s; placedAt[n] = nowS() - 1e4; }
      for (let i = 0; i < 3; i++) tickParts(nowS(), 1);
      az = a; pol = p; zoomGoal = zoom = z; spin = 0; userAt = performance.now() + 1e9;
      const [m, ty] = FRAME[Math.min(s, 6)]; rMul = m; target.set(0, ty, 14);
      const base = camera.aspect < 0.8 ? 430 : camera.aspect < 1.25 ? 380 : 345, r = base * rMul * zoom;
      camera.position.set(target.x + r * Math.sin(pol) * Math.sin(az), target.y + r * Math.cos(pol), target.z + r * Math.sin(pol) * Math.cos(az));
      camera.lookAt(target);
      draw();
      return { draws: renderer.info.render.calls, tris: renderer.info.render.triangles, px: [el.width, el.height] };
    },
    async bench(n = 30) { // CPU ms to issue a frame, and GPU ms to draw it (GPU timer, where the browser has one)
      const gl = renderer.getContext(), ext = gl.getExtension("EXT_disjoint_timer_query_webgl2"), qs = [];
      const c0 = performance.now();
      for (let i = 0; i < n; i++) {
        const q = ext && gl.createQuery(); if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        draw(); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q); }
      }
      const cpu = (performance.now() - c0) / n;
      await new Promise((r) => setTimeout(r, 1200));
      const g = qs.slice(3).map((q) => gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6).sort((a, b) => a - b);
      return { cpuMs: +cpu.toFixed(2), gpuMs: g.length ? +g[g.length >> 1].toFixed(2) : null, draws: renderer.info.render.calls, tris: renderer.info.render.triangles, px: [el.width, el.height], quality };
    },
  };
}

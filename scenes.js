/* Western General Contracting website — scrolling the opening screen zooms the 3D in and out,
   and further down the information fades in out of the depth. No libraries.
   Runs before app.js. Everything here is an extra: without scripts, or when the visitor asks their
   device for less motion, the page is the plain layout with nothing hidden. */
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // no 3D on this device: there is nothing to zoom, so keep the plain layout
  try { const gl = document.createElement("canvas").getContext("webgl2"); if (!gl) return; gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { return; }
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const root = document.documentElement;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const soft = (k) => k * k * (3 - 2 * k);
  const make = (cls, tag = "div") => Object.assign(document.createElement(tag), { className: cls });
  const own = (els) => els.forEach((e) => e.classList.remove("reveal")); // these no longer use the shared fade
  root.classList.add("fx");

  // things that move with the scroll: el is measured (it never moves itself), draw(rect, viewport height) moves what is inside
  const scenes = [];
  const scene = (el, draw) => el && scenes.push({ el, draw });

  /* ---------- things that fade in once, out of the depth ---------- */
  const once = (box, items, gap = 90, tilt = {}) => {
    if (!box || !items.length) return;
    own(items);
    items.forEach((it, i) => { it.classList.add("rise"); it.style.setProperty("--rx", `${tilt.x || 0}deg`); it.style.setProperty("--ry", `${(tilt.y || 0) * (tilt.mirror && i % 2 ? -1 : 1)}deg`); });
    let left = items.slice();
    scene(box, (r, vh) => {
      if (!left.length) return;
      const top0 = items[0].offsetParent === box ? 0 : box.offsetTop;
      const now = left.filter((it) => r.top + it.offsetTop - top0 < vh * 0.88);
      now.forEach((it, i) => { it.style.setProperty("--wait", `${i * gap}ms`); it.classList.add("play"); });
      if (now.length) left = left.filter((it) => !now.includes(it));
    });
  };

  // the service sheets swing in, each on its own arc
  const deck = $(".services");
  if (deck) {
    const sheets = $$(".svc", deck); own(sheets);
    scene(deck, (r, vh) => {
      const one = sheets[0].offsetLeft === sheets[1].offsetLeft, mid = r.width / 2, y0 = sheets[0].offsetTop, x0 = sheets[0].offsetLeft;
      const k = sheets.map((s) => soft(clamp((vh - (r.top + s.offsetTop - y0)) / (vh * 0.42)))), side = sheets.map((s) => (one ? 0 : (s.offsetLeft - x0 + s.offsetWidth / 2 - mid) / mid));
      sheets.forEach((s, i) => {
        const u = 1 - k[i];
        s.classList.toggle("moving", u > 0);
        s.style.transform = u ? `perspective(1100px) translate3d(${(side[i] * 90 * u).toFixed(1)}px,${(60 * u).toFixed(1)}px,${(-420 * u).toFixed(1)}px) rotateY(${(side[i] * -48 * u).toFixed(2)}deg) rotateX(${((one ? 34 : 16) * u).toFixed(2)}deg)` : "";
        s.style.opacity = u ? k[i].toFixed(3) : "";
      });
    });
  }

  once($(".why"), $$(".why-card"), 90, { x: -14 });

  once($(".industries"), $$(".ind"), 80, { x: -38 });

  /* ---------- projects: the screen holds still and the work passes by in an arc ---------- */
  const proj = $("#projects"), gal = $(".gallery", proj || root), list = $(".projects", proj || root);
  if (proj && gal && list) {
    const items = [...gal.children, ...list.children]; own(items);
    const pin = make("pin pan"), hold = make("hold"), track = make("reel"), head = $(".sec-head", proj);
    head.before(pin); track.append(gal, list); hold.append(head, track); pin.append(hold);
    // how far the row has to travel for the last card to end up inside the page margin
    let far = 0, at = [];
    const size = () => {
      far = Math.max(0, list.offsetLeft + list.offsetWidth - gal.offsetLeft - root.clientWidth + 2 * parseFloat(getComputedStyle(track).paddingLeft));
      at = items.map((e) => e.offsetLeft + e.offsetWidth / 2);
      pin.style.setProperty("--run", `${far}px`);
    };
    addEventListener("resize", size); addEventListener("load", size); size();
    scene(pin, (r, vh) => {
      const x = -far * clamp(-r.top / Math.max(1, r.height - vh)), half = root.clientWidth / 2;
      track.style.setProperty("--x", `${x.toFixed(1)}px`);
      items.forEach((e, i) => {
        const d = clamp((at[i] + x - half) / half, -1.5, 1.5), q = Math.sign(d) * Math.max(0, Math.abs(d) - 0.35); // flat in the middle, turning away at the sides
        e.style.setProperty("--turn", `${(-30 * q).toFixed(2)}deg`); e.style.setProperty("--big", (1 - 0.1 * Math.abs(q)).toFixed(3)); e.style.setProperty("--o", (1 - 0.45 * Math.abs(q)).toFixed(3));
      });
    });
  }

  /* ---------- about: the words light up as you read, over a look inside ---------- */
  const story = $(".about-text");
  if (story) {
    own([story]);
    const words = [];
    $$("p", story).forEach((p) => {
      const parts = p.textContent.split(/(\s+)/); p.textContent = "";
      parts.forEach((w) => { if (!w.trim()) { p.append(w); return; } const s = make("w", "span"); s.textContent = w; p.append(s); words.push(s); });
    });
    let lit = 0;
    scene(story, (r, vh) => {
      const n = Math.round(clamp((vh * 0.82 - r.top) / (r.height + vh * 0.22)) * words.length);
      while (lit < n) words[lit++].classList.add("lit");
      while (lit > n) words[--lit].classList.remove("lit");
    });
  }
  const mv = $(".about-mv"); if (mv) { own([mv]); once(mv, [...mv.children], 160, { y: -28 }); }
  const vals = $(".values"); if (vals) { own([vals]); once(vals, [...vals.children], 60, { x: -30 }); }

  const door = $("#wizard"); if (door) once(door.parentElement, [door], 0, { x: -16 });
  const join = $(".join"); if (join) once(join, [...join.children], 0, { y: 34, mirror: true });
  const faq = $(".faq"); if (faq) once(faq, [...faq.children], 80);

  /* ---------- the opening screen: it holds still while the scroll moves the camera in, then the page carries on ----------
     Scrolling down zooms in, scrolling up zooms out. The 3D lives here only; the sections below are plain. */
  const hero = $(".hero"), run3d = $(".hero-run");
  const hint = $(".hint-text"); if (hint) hint.textContent = "Scroll to zoom, drag to turn, click a place";
  let far = 1;
  const measure = () => { far = Math.max(1, run3d.offsetHeight - hero.offsetHeight); };
  new ResizeObserver(() => { measure(); ask(); }).observe(hero);
  addEventListener("resize", measure); measure();
  scene(run3d, (r) => {
    const z = clamp(-r.top / far), g = innerWidth > 640 && !window.wgcWorld?.() ? clamp(z / 0.5) : 0; // the words clear the way in the first half
    window.wgcZoom = z; window.wgcLeave = soft(g);
    hero.style.setProperty("--g", g.toFixed(4)); hero.classList.toggle("words-gone", g > 0.66);
  });
  let sent = "", stage;
  const point = (r) => {
    const v = r.bottom < 2 ? { off: true, key: "off" } : window.wgcWorld?.() ?? null; // scrolled past: stop drawing. Else wherever the visitor has gone (world.js)
    const key = v ? v.key : "hero";
    if (key === sent) return;
    sent = key; window.wgcView = v;
    if (!v?.off) { const n = v?.stage ?? null; if (n !== stage) { stage = n; document.dispatchEvent(new CustomEvent("wgc:scene", { detail: n })); } }
    document.dispatchEvent(new CustomEvent("wgc:view", { detail: v }));
  };

  /* ---------- one loop for all of it: measure everything first, then move things ---------- */
  let queued = false;
  const run = () => {
    queued = false;
    const vh = root.clientHeight, m = scenes.map((s) => s.el.getBoundingClientRect()), top = run3d.getBoundingClientRect();
    scenes.forEach((s, i) => { const r = m[i]; if (r.top < vh * 1.3 && r.bottom > -vh * 0.5) s.draw(r, vh); });
    point(top);
  };
  window.wgcPoint = run;
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  addEventListener("load", ask);
  document.addEventListener("DOMContentLoaded", run); // after app.js is listening
})();

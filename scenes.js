/* Western General Contracting website — the 3D building stays behind the page, the camera flies to
   what each section talks about, and the information fades in out of the depth. No libraries.
   Runs before app.js. Everything here is an extra: without scripts, or when the visitor asks their
   device for less motion, the page is the plain layout with nothing hidden. */
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // no 3D on this device: the chapters would have nothing behind them, so keep the plain layout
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

  /* ---------- where the camera goes ----------
     t: the point it looks at (feet; the street is +z, the building spans x ±42, z ±27, roof at 28)
     r: distance (1 = the opening view), az: direction, pol: height (1.5 = eye level, 0.6 = from above) */
  const VIEW = {
    inside: { stage: 6, t: [6, 16, -2], r: 0.34, az: 0.5, pol: 0.84, cut: true },
    columns: { stage: 6, t: [0, 15, 24], r: 0.42, az: -0.5, pol: 1.45, drift: 0.02 },
    whole: { stage: 6, t: [0, 10, 14], r: 0.92, az: 0.9, pol: 1.12, drift: 0.05 },
    street: { stage: 6, t: [0, 12, 40], r: 0.62, az: 0.25, pol: 1.42, drift: 0.02 },
  };
  // project management: the job goes from an empty lot to a finished building, one task at a time
  const JOB = [
    { stage: 0, t: [0, 0, 10], r: 0.62, az: 0.1, pol: 0.62 }, { stage: 0, t: [-34, 3, 72], r: 0.4, az: 0.5, pol: 1.15 },
    { stage: 1, t: [0, 2, 4], r: 0.6, az: 0.75, pol: 1.05 }, { stage: 2, t: [0, 14, 0], r: 0.68, az: 1.0, pol: 1.25 },
    { stage: 3, t: [0, 20, 0], r: 0.6, az: 1.25, pol: 1.05 }, { stage: 4, t: [0, 14, 6], r: 0.66, az: 0.95, pol: 1.25 },
    { stage: 5, t: [0, 14, 22], r: 0.52, az: 0.45, pol: 1.38 }, { stage: 5, t: [4, 16, -2], r: 0.36, az: 0.3, pol: 0.86, cut: true },
    { stage: 6, t: [0, 11, 16], r: 0.8, az: 0.05, pol: 1.3 },
  ];
  const windows = []; // sections the 3D shows through: { el, view() }
  const look = (sel, view) => { const el = $(sel); if (el) windows.push({ el, view: typeof view === "function" ? view : () => view }); };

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

  /* ---------- chapters: the building stays in the middle and the scroll itself turns it ----------
     Each chapter: hold, then turn towards the next one. Near the end of the turn the light and the building change
     together; the old caption lifts away, there is a short beat with none, and the new one settles in. */
  const TURN = 0.4, SWAP = 0.84; // where in a chapter the turn starts, and where the change happens
  const mix = (a, b, k) => a + (b - a) * k;
  // opts: step = screens of scrolling per chapter, whole = one scene that grows through all the chapters, names = chapter names to jump to
  const chapters = (box, views, opts = {}) => {
    const items = [...box.children], n = items.length, pin = make("pin"), hold = make("hold"), marks = make("marks");
    own([box, ...items]); box.classList.add("chapters");
    pin.style.setProperty("--n", n); if (opts.step) pin.style.setProperty("--step", `${opts.step}vh`);
    if (!opts.names) marks.setAttribute("aria-hidden", "true"); else { marks.classList.add("named"); marks.setAttribute("role", "group"); marks.setAttribute("aria-label", "Jump to a trade"); }
    box.before(pin); pin.append(hold); hold.append(box, marks);
    const jump = (i, behavior) => { const r = pin.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (r.height - root.clientHeight) * ((i + 0.5) / n), behavior }); };
    items.forEach((c, i) => {
      const m = make("mark", opts.names ? "button" : "i");
      if (opts.names) { m.type = "button"; m.append(Object.assign(make("mark-name", "span"), { textContent: opts.names[i] })); m.addEventListener("click", () => jump(i, "smooth")); }
      marks.append(m);
    });
    let at = 0;
    scene(pin, (r, vh) => {
      at = clamp(-r.top / Math.max(1, r.height - vh)) * n;
      items.forEach((c, i) => {
        // first one is there on arrival, last one stays until the section leaves
        const come = i === 0 ? clamp((vh * 0.4 - r.top) / (vh * 0.3)) : clamp((at - i - 0.03) / 0.1), go = i === n - 1 ? 0 : clamp((at - i - SWAP) / 0.1);
        const o = soft(come) * (1 - soft(go));
        c.style.setProperty("--o", o.toFixed(3)); c.style.setProperty("--v", o > 0.01 ? "visible" : "hidden");
        c.style.setProperty("--y", `${(18 * (1 - soft(come)) - 14 * soft(go)).toFixed(1)}px`);
        marks.children[i].style.setProperty("--f", clamp(at - i).toFixed(3)); marks.children[i].classList.toggle("now", Math.min(n - 1, Math.floor(at)) === i);
      });
    });
    // a keyboard visitor who tabs to a chapter gets that chapter on screen
    items.forEach((c, i) => c.addEventListener("focus", () => {
      if (!c.matches(":focus-visible")) return;
      jump(i, "instant");
    }));
    return () => { // the camera for this exact scroll position
      const i = Math.min(n - 1, Math.floor(at)), f = at - i, A = views[i], B = views[Math.min(n - 1, i + 1)], last = i === n - 1, k = last ? 0 : soft(clamp((f - TURN) / (1 - TURN)));
      // an extra scene can start coming up before its chapter (lead) and finishes a little into it (tail)
      const j = B.place && !last && f > 1 - (B.lead || 1 - SWAP) ? i + 1 : f > SWAP && !last ? i + 1 : i, X = views[j], lead = X.lead || 1 - SWAP;
      const dark = (v) => (v.dawn ? 1 : v.mood || 0), dawn = A.dawn ? 1 - soft(clamp((f - 0.08) / 0.42)) : dark(A);
      const now = f > SWAP ? B : A, sway = (A.sway || 0) * (last ? f : (Math.min(f, TURN) / TURN) * (1 - k)); // never quite still
      return { stage: now.stage, cut: now.cut, place: X.place, grow: opts.whole ? at / n : X.place ? clamp((at - j + lead) / (lead + (X.tail || 0.4))) : 1, t: A.t.map((v, j) => mix(v, B.t[j], k)), r: mix(A.r, B.r, k), pol: mix(A.pol, B.pol, k),
        az: mix(A.az, B.az, k) + sway, mood: mix(dawn, last ? dawn : dark(B), soft(clamp((f - SWAP + 0.05) / 0.1))), mid: true, live: true };
    };
  };

  // three divisions: one continuous turn around the site, from daylight on the trench, down into the sewer dig, to steel at night, to the fabrication shop next door
  const divs = $(".divisions");
  if (divs) { // the infrastructure card becomes two scenes: utilities, then the deep sewer dig (same services, split in two)
    const one = divs.children[0], two = one.cloneNode(true);
    $("p", one).textContent = "Excavation, trenching, site prep and underground utilities.";
    $("h3", two).textContent = "Sewer & Retaining Walls"; $("p", two).textContent = "Sanitary sewer, foundations and retaining walls."; one.after(two);
  }
  if (divs) look("#divisions", chapters(divs, [
    { stage: 0, t: [-34, 3, 72], r: 0.4, az: 0.3, pol: 1.16, sway: 0.25 },
    { stage: 0, t: [-134, 5, 12], r: 0.42, az: 0.9, pol: 0.86, sway: 0.25, place: "dig", lead: 0.46, tail: 0.3 },
    { stage: 2, t: [0, 13, 0], r: 0.66, az: 1.85, pol: 1.3, sway: 0.2, mood: 1 },
    { stage: 6, t: [0, 5.5, 0], r: 0.5, az: 2.2, pol: 0.94, sway: 0.4, place: "shop", dawn: true, tail: 0.42 },
  ]));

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
  look("#why", VIEW.columns);

  // trade by trade: one room goes from bare slab to finished, and the camera leans towards the trade at work
  const tb = $("#interiors .pm");
  if (tb) {
    const at = (x, z, r, az, pol = 1.12) => ({ stage: 6, place: "room", t: [x, 4.6, z], r, az, pol, sway: 0.08 });
    look("#interiors", chapters(tb, [
      at(0, -1, 0.27, 0.42), at(-6, -5, 0.19, 0.08), at(-3, -3, 0.23, 0.35), at(0, -4, 0.24, 0.2, 1.2), at(-2, -3, 0.24, 0.42),
      at(1, -3, 0.24, 0.5), at(-9, -3, 0.2, 0.12, 1.02), at(5, -4, 0.21, 0.5), at(6, -1, 0.22, 0.62, 0.98), { ...at(0.5, -1.5, 0.225, 0.34), mood: 0.75 },
    ], { step: 80, whole: true, names: [...tb.children].map((c) => $("b", c).textContent) }));
  }

  const pm = $("#management .pm");
  if (pm) look("#management", chapters(pm, JOB));

  once($(".industries"), $$(".ind"), 80, { x: -38 });
  look("#industries", VIEW.whole);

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
  look("#about", { ...VIEW.inside, drift: 0.03 });

  const door = $("#wizard"); if (door) once(door.parentElement, [door], 0, { x: -16 });
  look("#start", VIEW.street);
  const join = $(".join"); if (join) once(join, [...join.children], 0, { y: 34, mirror: true });
  const faq = $(".faq"); if (faq) once(faq, [...faq.children], 80);
  look("#faq", { ...VIEW.whole, az: -0.7 });

  /* ---------- tell the 3D what to show: the section with the most of the screen decides ---------- */
  const hero = $(".hero");
  // leaving the opening screen: the words drift off at their own speeds while the building moves to the middle
  scene(hero, (r, vh) => {
    const g = innerWidth > 640 ? clamp(-r.top / vh) : 0;
    window.wgcLeave = soft(g); hero.style.setProperty("--g", g.toFixed(4));
  });
  let sent = "", stage;
  const point = (rects, vh) => {
    const seen = (r) => Math.max(0, Math.min(vh, r.bottom) - Math.max(0, r.top));
    let best = seen(rects[0]), w = null;
    windows.forEach((x, i) => { const s = seen(rects[i + 1]); if (s > best) { best = s; w = x; } });
    let v = null;
    if (best < 2) v = { off: true, key: "off" }; // a solid section covers the screen
    else if (w) { const s = w.view(); v = { ...s, key: w.el.id + s.stage + (s.live ? "" : s.az), finished: true }; }
    const key = v ? v.key + (v.live ? v.az.toFixed(4) + v.r.toFixed(4) + v.mood + v.place + v.grow.toFixed(3) : "") : "hero";
    if (key === sent) return;
    sent = key; window.wgcView = v;
    if (!v?.off) { const n = v ? v.stage : null; if (n !== stage) { stage = n; document.dispatchEvent(new CustomEvent("wgc:scene", { detail: n })); } }
    document.dispatchEvent(new CustomEvent("wgc:view", { detail: v }));
  };

  /* ---------- one loop for all of it: measure everything first, then move things ---------- */
  let queued = false;
  const run = () => {
    queued = false;
    const vh = root.clientHeight, m = scenes.map((s) => s.el.getBoundingClientRect()), w = [hero, ...windows.map((x) => x.el)].map((e) => e.getBoundingClientRect());
    scenes.forEach((s, i) => { const r = m[i]; if (r.top < vh * 1.3 && r.bottom > -vh * 0.5) s.draw(r, vh); });
    point(w, vh);
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  addEventListener("load", ask);
  document.addEventListener("DOMContentLoaded", run); // after app.js is listening
})();

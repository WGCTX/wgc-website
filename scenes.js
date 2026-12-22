/* Western General Contracting website — one animation per kind of information. No libraries.
   Runs before app.js. Everything here is an extra: without scripts, or when the visitor asks their
   device for less motion, the page is the plain layout with nothing hidden. */
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const root = document.documentElement;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (k) => 1 - Math.pow(1 - k, 3);
  const make = (cls, tag = "div") => Object.assign(document.createElement(tag), { className: cls });
  const own = (els) => els.forEach((e) => e.classList.remove("reveal")); // these no longer use the shared fade
  root.classList.add("fx");

  // scenes tied to the scroll: el is measured (it never moves itself), draw(rect, viewport height) moves what is inside
  const scenes = [];
  const scene = (el, draw) => el && scenes.push({ el, draw });
  // scenes that play once: each item starts when its resting place is on screen
  const once = (box, items, rowDelay = 90) => {
    if (!box || !items.length) return;
    own(items);
    let left = items.slice();
    scene(box, (r, vh) => {
      if (!left.length) return;
      const top0 = items[0].offsetParent === box ? 0 : box.offsetTop;
      const now = left.filter((it) => r.top + it.offsetTop - top0 < vh * 0.86);
      now.forEach((it, i) => { it.style.setProperty("--wait", `${i * rowDelay}ms`); it.classList.add("play"); });
      if (now.length) left = left.filter((it) => !now.includes(it));
    });
  };

  /* 1. Divisions: the screen holds still and each division draws itself */
  const L = (d, i, c = "") => `<path pathLength="1" class="ln ${c}" style="--i:${i}" d="${d}"/>`;
  const ART = [
    // a steel frame goes up and the crane sets the last beam
    L("M20 380H540", 0) + L("M90 380V170M210 380V170M330 380V170", 1) + L("M90 275H330M90 170H330", 2) + L("M90 275L210 170M210 275L330 170", 3, "thin")
    + L("M110 170v-14h200v14M130 156v14M150 156v14M170 156v14M190 156v14M210 156v14M230 156v14M250 156v14M270 156v14M290 156v14", 4, "thin")
    + L("M440 380V50M464 380V50M440 350l24-30M440 320l24-30M440 290l24-30M440 260l24-30M440 230l24-30M440 200l24-30M440 170l24-30M440 140l24-30M440 110l24-30", 1, "thin")
    + L("M150 50H530M452 24L170 50M452 24L520 50M452 24V50", 2, "hot")
    + `<clipPath id="jib"><path d="M0 50H560V400H0z"/></clipPath><g clip-path="url(#jib)"><g class="hoist"><path class="ln on" d="M270 -200V96M270 96l-52 22M270 96l52 22"/><path class="ln on hot fat" d="M206 122H334"/></g></g>`,
    // the ground is cut open, the pipe slides in and the manhole ties it together
    L("M20 150H120L160 330H470L500 150H545", 0) + L("M40 150l-12 14M66 150l-12 14M92 150l-12 14M530 150l-12 14", 1, "thin") + L("M170 318H462", 1, "thin")
    + `<g class="pipe"><path class="ln on hot" d="M178 262H300V306H178zM300 256h14v56h-14z"/><path class="ln on hot" d="M314 262H398V306H314z"/></g>`
    + L("M404 330V120H456V330M396 120H464M412 160h36M412 190h36M412 220h36M412 250h36", 2)
    + L("M60 146h92M60 146a11 11 0 0 1 0-24h92a11 11 0 0 1 0 24M74 122V84h44l18 38M84 92h26l10 22H84z", 3)
    + `<g class="dig">${L("M130 108L196 44L262 96", 3, "fat")}${L("M262 96L250 168M250 168l-26 6l4 30l34 4l10-32z", 4, "hot")}</g>`,
    // the cutter crosses the sheet and leaves finished parts behind
    L("M50 330L120 210H500L540 330zM70 330v46M520 330v46", 0) + L("M92 318L148 222H476L508 318z", 1, "thin")
    + L("M158 300l24-56h60l-12 30h-30l-10 26z", 2, "hot") + L("M286 272a34 18 0 1 0 68 0a34 18 0 1 0-68 0M306 272a14 7 0 1 0 28 0a14 7 0 1 0-28 0", 3, "hot") + L("M392 300l-8-56h64l22 56zM408 288l-4-30h30l12 30z", 4, "hot")
    + `<g class="gantry">${L("M96 330V130H150V210M96 130l20-22h54l-20 22M170 108v84", 1)}<path class="ln on" d="M108 150h30v52h-30zM116 202h14v18h-14z"/><path class="ln on hot fat" d="M123 220v34"/></g>`,
  ];
  const divs = $(".divisions");
  if (divs) {
    const cards = $$(".div-card", divs), pin = make("pin"), hold = make("hold"), marks = make("marks");
    own(cards);
    divs.before(pin); pin.append(hold); hold.append(divs, marks);
    marks.setAttribute("aria-hidden", "true");
    cards.forEach((c, i) => {
      const text = make("div-text"); text.append(...c.children); c.append(text);
      c.insertAdjacentHTML("beforeend", `<svg class="art art${i + 1}" viewBox="0 0 560 400" aria-hidden="true">${ART[i]}</svg>`);
      marks.append(make("mark", "i"));
    });
    scene(pin, (r, vh) => {
      const run = Math.max(1, r.height - vh), at = clamp(-r.top / run) * cards.length, now = Math.min(cards.length - 1, Math.floor(at));
      cards.forEach((c, i) => {
        const k = i === 0 ? clamp((vh * 0.7 - r.top) / (vh * 0.7 + run / cards.length * 0.7)) : clamp((at - i) / 0.7 + 0.12);
        c.style.setProperty("--d", (i > now ? 0 : i < now ? 1 : k).toFixed(4));
        c.classList.toggle("now", i === now); c.classList.toggle("past", i < now);
        marks.children[i].style.setProperty("--f", clamp(at - i).toFixed(3));
      });
    });
    // a keyboard visitor who tabs to a division gets that division on screen
    cards.forEach((c, i) => c.addEventListener("focus", () => {
      if (!c.matches(":focus-visible")) return;
      const r = pin.getBoundingClientRect();
      scrollTo({ top: scrollY + r.top + (r.height - root.clientHeight) * ((i + 0.75) / cards.length), behavior: "instant" });
    }));
  }

  /* 2. Services: a stack of plan sheets is dealt out onto the table (phones: each sheet unfolds) */
  const deck = $(".services");
  if (deck) {
    const sheets = $$(".svc", deck); own(sheets);
    const set = (s, k, t) => { s.style.transform = k >= 1 ? "" : t; s.style.opacity = k >= 1 ? "" : clamp(k * 4).toFixed(2); s.classList.toggle("moving", k < 1); };
    scene(deck, (r, vh) => {
      const one = sheets[0].offsetLeft === sheets[1].offsetLeft, midX = r.width / 2, midY = sheets[0].offsetTop + sheets[0].offsetHeight / 2;
      sheets.forEach((s, i) => {
        if (one) {
          const k = ease(clamp((vh * 0.98 - (r.top + s.offsetTop - sheets[0].offsetTop)) / (vh * 0.34)));
          set(s, k, `perspective(900px) rotateX(${(-70 * (1 - k)).toFixed(2)}deg)`);
        } else {
          const k = ease(clamp((vh * 0.88 - r.top) / (vh * 0.5) * 1.5 - i * 0.1)), u = 1 - k;
          const dx = midX - (s.offsetLeft - sheets[0].offsetLeft + s.offsetWidth / 2), dy = midY - (s.offsetTop + s.offsetHeight / 2);
          set(s, k, `translate(${(dx * u).toFixed(1)}px,${(dy * u).toFixed(1)}px) rotate(${((i % 2 ? 1 : -1) * (4 + i * 1.6) * u).toFixed(2)}deg)`);
          s.style.zIndex = k >= 1 ? "" : String(10 - i);
        }
      });
    });
  }

  /* 3. What sets WGC apart: blocks are lowered into the wall from the bottom row up */
  const wall = $(".why");
  if (wall) {
    const blocks = $$(".why-card", wall); own(blocks);
    let set = false;
    scene(wall, (r, vh) => {
      const one = blocks[1].offsetTop !== blocks[2].offsetTop;
      if (one) { blocks.forEach((b) => { if (r.top + b.offsetTop - blocks[0].offsetTop < vh * 0.88) b.classList.add("play"); }); return; }
      if (set || r.top > vh * 0.62) return;
      set = true;
      const rows = [...new Set(blocks.map((b) => b.offsetTop))].sort((a, b) => b - a);
      blocks.forEach((b, i) => { b.style.setProperty("--wait", `${rows.indexOf(b.offsetTop) * 260 + (i % 3) * 90}ms`); b.classList.add("play"); });
    });
  }

  /* 4. Project management: the schedule fills in as the today line moves across it */
  const pm = $(".pm");
  if (pm) {
    const rows = $$(":scope > div", pm), n = rows.length;
    own([pm]); pm.classList.add("gantt");
    // [start, length] of each bar, as a share of the chart: planning first, control all the way through, closeout last
    const BAR = [[0, .2], [.1, .2], [.24, .26], [.2, .18], [.34, .6], [.34, .6], [.42, .5], [.3, .64], [.84, .16]];
    rows.forEach((d, i) => {
      const [a, w] = BAR[i] || [i / n, 1 / n], t = make("track"), b = make("bar", "i");
      t.setAttribute("aria-hidden", "true"); t.style.setProperty("--a", a); t.style.setProperty("--w", w); t.append(b); d.append(t);
    });
    scene(pm, (r, vh) => {
      const p = clamp((vh * 0.8 - r.top) / (r.height + vh * 0.12));
      pm.style.setProperty("--p", p.toFixed(4));
      rows.forEach((d, i) => {
        const [a, w] = BAR[i] || [i / n, 1 / n], k = clamp((p - a) / w);
        d.lastElementChild.style.setProperty("--k", k.toFixed(4));
        d.classList.toggle("on", k > 0); d.classList.toggle("done", k >= 1);
      });
    });
  }

  /* 5. Industries: each building is drawn line by line */
  const inds = $$(".ind");
  inds.forEach((d) => $$("path", d).forEach((p) => p.setAttribute("pathLength", "1")));
  once($(".industries"), inds, 170);

  /* 6. Projects: the screen holds still and the work goes by sideways */
  const proj = $("#projects"), gal = $(".gallery", proj || root), list = $(".projects", proj || root);
  if (proj && gal && list) {
    own([...gal.children, ...list.children]);
    const pin = make("pin pan"), hold = make("hold"), track = make("reel"), head = $(".sec-head", proj);
    head.before(pin); track.append(gal, list); hold.append(head, track); pin.append(hold);
    // how far the row has to travel for the last card to end up inside the page margin
    const travel = () => Math.max(0, list.offsetLeft + list.offsetWidth - gal.offsetLeft - root.clientWidth + 2 * parseFloat(getComputedStyle(track).paddingLeft));
    let far = 0;
    const size = () => { far = travel(); pin.style.setProperty("--run", `${far}px`); };
    addEventListener("resize", size); addEventListener("load", size);
    new ResizeObserver(size).observe(track); size();
    scene(pin, (r, vh) => {
      track.style.setProperty("--x", `${(-far * clamp(-r.top / Math.max(1, r.height - vh))).toFixed(1)}px`);
    });
  }

  /* 7. About: the words light up as you read */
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
  const mv = $(".about-mv"); if (mv) { own([mv]); once(mv, [...mv.children], 160); }
  const vals = $(".values"); if (vals) { own([vals]); once(vals, [...vals.children], 70); }

  /* 8. The request form opens like a shop door; the two "work with us" cards meet in the middle; questions rule themselves in */
  const door = $("#wizard"); if (door) once(door.parentElement, [door]);
  const join = $(".join"); if (join) once(join, [...join.children], 0);
  const faq = $(".faq"); if (faq) once(faq, [...faq.children], 90);

  /* ---------- one loop for all of it: measure everything first, then move things ---------- */
  let queued = false;
  const run = () => {
    queued = false;
    const vh = root.clientHeight, m = scenes.map((s) => s.el.getBoundingClientRect());
    scenes.forEach((s, i) => { const r = m[i]; if (r.top < vh * 1.3 && r.bottom > -vh * 0.5) s.draw(r, vh); });
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  addEventListener("load", ask);
  run();
})();

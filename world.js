/* Western General Contracting website — the 3D is a place you can go into.
   Click the dirt and you are at the sewer dig, click the building and you are in the offices, where each small room
   opens the part of the page it stands for (proposal, planning, projects, ...); one leads on to the trades. site3d.js says what was clicked ("wgc:pick"); this file knows the places, flies there and shows the words.
   Everything said here is also on the page itself, so nothing is lost without 3D. No libraries. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const hero = $(".hero"), host = $("#site3d");
  if (!hero || !host) return;
  const touch = matchMedia("(pointer: coarse)").matches;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- the places ----------
     view: t = the point looked at (feet), r = distance, az = direction, pol = height; p = where its name floats */
  const shop = (x, z, y = 4) => [-8 - x, y, -128 - z]; // the shop floor is drawn turned around
  const room = (x, z, r, az, pol = 1.12) => ({ place: "room", stage: 6, t: [x, 4.6, z], r, az, pol });
  // the offices: eight small rooms, four each side of a corridor (OFFICE in site3d.js). show = the sections of the page this room holds
  const cell = (i) => [-18 + 12 * (i % 4), i < 4 ? -9 : 9];
  const office = (i, name, text, show) => { const [x, z] = cell(i); return [name, text, { place: "office", stage: 6, finished: true, t: [x, 3, z], r: 0.125, az: i < 4 ? 0.22 : 0.3, pol: 0.86, panel: !!show }, [140 + x, i < 4 ? 11 : 6.5, z - (i < 4 ? 4 : 0)], null, show]; };
  const PLACES = {
    office: {
      name: "Offices", pin: [2, 38, 14], line: "Step into a room. Ask for a proposal, see how we plan a job, look at our work or meet the company.",
      view: { place: "office", stage: 6, finished: true, t: [0, 1, 0.5], r: 0.325, az: 0.3, pol: 0.74 }, more: ["/about/", "WGC"],
      items: [
        office(0, "Proposal office", "", ["start"]),
        office(1, "Planning office", "", ["management"]),
        office(2, "Services", "", ["services", "industries"]),
        office(3, "Project room", "", ["projects"]),
        office(4, "Reception", "", ["contact", "faq"]),
        office(5, "About us", "", ["about", "why", "divisions"]),
        office(6, "Careers", "", ["join"]),
        office(7, "Interiors", ""), // being built out: leads to the trade room
      ],
    },
    infra: {
      name: "Infrastructure", pin: [-128, 13, 6], line: "Excavation, trenching, site prep, underground utilities, sanitary sewer and retaining walls.",
      view: { place: "dig", t: [-131, 1, 8], r: 0.46, az: 0.72, pol: 0.98 }, more: ["/services/underground-utilities/", "Underground utilities"],
      items: [
        ["Sanitary sewer", "Pipe set on bedding inside a trench shield, with manholes brought up to street level.", { place: "dig", t: [-128, -3, 22], r: 0.25, az: 0.55, pol: 0.78 }, [-134, -3, 22], ["/services/underground-utilities/", "Underground utilities"]],
        ["Excavation", "Digging, trenching and grading, with the sides sloped or shielded so the crew can work safely.", { place: "dig", t: [-126, 4, 0], r: 0.27, az: 0.5, pol: 1.12 }, [-126, 12, 1], ["/services/excavation-site-work/", "Excavation and site work"]],
        ["Retaining walls", "Footing, steel, forms and concrete, poured one bay after another.", { place: "dig", t: [-134, 5, -22], r: 0.27, az: 0.3, pol: 1.12 }, [-140, 13, -24], ["/services/concrete-foundations/", "Concrete and foundations"]],
        ["Utility lines", "Sewer and water lines run from the building to the street before anything is paved over.", { stage: 0, finished: true, t: [-34, 3, 72], r: 0.4, az: 0.3, pol: 1.12 }, null, ["/services/underground-utilities/", "Underground utilities"]],
      ],
    },
    structure: {
      name: "Structure and roof", pin: [34, 33, -22], line: "Concrete, steel, roofing and walls, in the order they go up.",
      view: { stage: 2, t: [0, 14, 0], r: 0.68, az: 0.8, pol: 1.22 }, more: ["/services/structural-construction/", "Structural construction"],
      items: [
        ["Concrete", "Spread footings and grade beams, anchor bolts set, rebar inspected, slab on grade poured.", { stage: 1, t: [0, 2, 4], r: 0.6, az: 0.75, pol: 1.02 }, null, ["/services/concrete-foundations/", "Concrete and foundations"]],
        ["Steel", "Columns, beams, bar joists and metal deck, bolted and braced.", { stage: 2, t: [0, 14, 0], r: 0.62, az: 0.85, pol: 1.24 }, null, ["/services/structural-construction/", "Structural construction"]],
        ["Roofing", "Roof deck and membrane, rooftop units, curbs and drains: the building is dried in.", { stage: 3, t: [0, 24, 0], r: 0.5, az: 0.7, pol: 0.86 }, null, ["/services/roofing/", "Roofing"]],
        ["Walls", "Stone base, limestone walls and arches, with the building systems behind them inspected.", { stage: 4, t: [0, 14, 8], r: 0.58, az: 0.9, pol: 1.24 }, null, ["/services/commercial-construction/", "Commercial construction"]],
        ["Storefront", "Arched steel windows, the columned entrance and the overhead doors.", { stage: 5, t: [0, 14, 24], r: 0.44, az: 0.4, pol: 1.34 }, null, ["/services/commercial-construction/", "Commercial construction"]],
      ],
    },
    room: {
      name: "Interiors", line: "One room, every trade. Click the tile, the walls, the floor or the furniture. Click a wall again to see what is behind it.",
      view: { ...room(0.5, -0.5, 0.235, 0.36), grow: 1 }, all: "Finished room", more: ["/services/commercial-remodeling/", "Commercial remodeling"],
      items: [
        ["Framing", "Light-gauge studs set plumb and braced, with openings framed for doors and windows.", room(0, -1, 0.24, 0.42)],
        ["Plumbing", "Supply, drain and vent lines run in the walls through licensed trades.", room(-5, -5, 0.19, 0.08)],
        ["Electrical", "Panel, boxes and wiring run through licensed trades.", room(-3, -3, 0.22, 0.35)],
        ["HVAC", "Ductwork and grilles coordinated through licensed trades.", room(0, -3, 0.23, 0.2, 1.2)],
        ["Insulation", "Every stud space filled before the walls close.", room(-1, -3, 0.23, 0.42)],
        ["Drywall", "Sheets hung, taped and finished once the rough-ins are signed off.", room(1, -3, 0.23, 0.5)],
        ["Tile", "Floors and walls laid out first, then set course by course.", room(-8, -3, 0.18, 0.14, 1.0)],
        ["Paint", "Walls prepped, primed and painted to your colors.", room(5, -4, 0.2, 0.5)],
        ["Flooring", "Planks laid and base installed after the overhead work is done.", room(6, -1, 0.2, 0.6, 0.96)],
        ["Millwork and fixtures", "Cabinets from our own shop, then counters, fixtures and lights.", room(6, -4, 0.175, 0.32, 1.14), null, ["/services/custom-cabinetry/", "Custom cabinetry"]],
      ],
    },
    shop: {
      name: "Manufacturing", pin: [-8, 27, -115], line: "CNC and custom fabrication: machining, routing, cabinetry, architectural millwork and metal fabrication.",
      view: { place: "shop", stage: 6, finished: true, t: [-8, 3, -127], r: 0.44, az: -0.78, pol: 0.94 }, more: ["/services/cnc-fabrication/", "CNC and metal fabrication"],
      items: [
        ["CNC machining", "Parts cut from solid stock, checked and repeatable.", { place: "shop", stage: 6, finished: true, t: shop(-28, -6), r: 0.19, az: -0.8, pol: 1.05 }, shop(-29, -7, 12), ["/services/cnc-fabrication/", "CNC and metal fabrication"]],
        ["Routing", "Cabinet parts, panels and millwork cut from sheet stock.", { place: "shop", stage: 6, finished: true, t: shop(-9, -10, 3), r: 0.16, az: -0.6, pol: 0.95 }, shop(-9, -12, 7), ["/services/custom-cabinetry/", "Custom cabinetry"]],
        ["Plate cutting", "Base plates, gussets and brackets cut from steel plate.", { place: "shop", stage: 6, finished: true, t: shop(14, -10, 3), r: 0.16, az: -0.6, pol: 0.95 }, shop(14, -12, 7), ["/services/cnc-fabrication/", "CNC and metal fabrication"]],
        ["Cabinetry", "Boxes, doors and hardware put together in our shop, then installed by our crew.", { place: "shop", stage: 6, finished: true, t: shop(2, 7, 3), r: 0.17, az: -0.35, pol: 0.98 }, shop(6, 7, 8), ["/services/custom-cabinetry/", "Custom cabinetry"]],
        ["Welding", "Frames, railings and supports welded and finished in the shop.", { place: "shop", stage: 6, finished: true, t: shop(25, 12, 3), r: 0.16, az: -0.75, pol: 1.02 }, shop(26, 14, 8), ["/services/cnc-fabrication/", "CNC and metal fabrication"]],
      ],
    },
  };
  const parse = (id) => { const [k, i] = String(id).split(":"); return PLACES[k] ? { k, i: i === undefined || i === "" ? -1 : +i } : null; };
  const k0 = (n) => (n === "Offices" ? "the offices" : n.toLowerCase());
  window.wgcName = (id) => { const q = parse(id), P = q && PLACES[q.k]; return !P ? "" : q.i >= 0 ? P.items[q.i][0] : `Go to ${k0(P.name)}`; };

  /* ---------- the words over the 3D ---------- */
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; if (tag === "button") e.type = "button"; return e; };
  const card = mk("div", "world"), back = mk("button", "world-back", "Back to the site"), body = mk("div", "world-body"), chips = mk("div", "world-chips");
  const where = mk("p", "eyebrow"), title = mk("h2"), text = mk("p", "world-text"), cta = mk("div", "world-cta"), ask = mk("a", "btn btn-primary", "Request a proposal"), more = mk("a", "world-more");
  ask.href = "#start"; title.tabIndex = -1; card.hidden = true; chips.setAttribute("role", "group"); body.setAttribute("aria-live", "polite");
  cta.append(ask, more); body.append(where, title, text, cta); card.append(back, body, chips);
  $(".buildbar", hero).before(card);
  const dip = mk("div", "world-dip"), pinBox = mk("div", "pins"); dip.setAttribute("aria-hidden", "true"); hero.append(dip, pinBox);

  const setPins = (list) => { // [{ id, p, name }]
    pinBox.textContent = "";
    window.wgcPins = list.map(({ id, p, name }) => { const el = mk("button", "pin3d", name); el.addEventListener("click", () => go(id)); pinBox.append(el); return { el, p }; });
  };
  const home = () => setPins(Object.entries(PLACES).filter(([, P]) => P.pin).map(([k, P]) => ({ id: k, p: P.pin, name: P.name })));

  /* ---------- the panel: the page's own sections, opened from their room ----------
     Only when scenes.js runs (.fx); otherwise the sections are simply further down the page. */
  const info = $("#info"), fx = () => !!info && document.documentElement.classList.contains("fx");
  const bar = mk("div", "info-bar"), out = mk("button", "info-back", "All offices"), shut = mk("button", "info-x"); shut.setAttribute("aria-label", "Close and go back to the site");
  const openInfo = (list, name) => {
    [...info.children].forEach((c) => c.classList.toggle("on", !!list && list.includes(c.id)));
    list?.forEach((id, n) => { document.getElementById(id).style.order = n; });
    info.classList.toggle("open", !!list); hero.classList.toggle("has-info", !!list); document.documentElement.classList.toggle("info-open", !!list);
    if (list) { info.setAttribute("aria-label", name); info.scrollTop = 0; } else if (info.contains(document.activeElement)) document.activeElement.blur();
  };
  if (info) { bar.append(out, shut); info.prepend(bar); info.setAttribute("role", "region"); info.tabIndex = -1; }

  /* ---------- going somewhere ---------- */
  let here = null, view = null, turn = 0;
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  window.wgcWorld = () => view; // scenes.js asks for it while the opening screen is on show
  let held = null;
  const send = (v, snap) => {
    view = v; window.wgcSnap = !!(snap || calm);
    if (window.wgcPoint) { window.wgcPoint(); return; }
    // no scroll scenes on this page (the visitor asked for less motion): tell the 3D directly
    const n = v?.stage ?? null; if (n !== held) { held = n; document.dispatchEvent(new CustomEvent("wgc:scene", { detail: n })); }
    window.wgcView = v; document.dispatchEvent(new CustomEvent("wgc:view", { detail: v }));
  };
  const viewOf = (k, i) => {
    const P = PLACES[k], v = { world: true, ...(i >= 0 ? P.items[i][2] : P.view), key: `world:${k}:${i}` };
    if (k === "room") { v.finished = true; v.grow = i < 0 ? 1 : (i + 0.72) / 10; if (i >= 0) v.trade = i; if (i === 9) v.grow = 1; }
    v.spots = P.items.flatMap((it, j) => (it[3] ? [{ id: `${k}:${j}`, p: it[3] }] : []));
    return v;
  };
  const words = (k, i) => {
    const P = PLACES[k], it = P.items[i], link = it?.[4] || P.more;
    where.textContent = it ? P.name : "You are here"; title.textContent = it ? it[0] : P.name; text.textContent = it ? it[1] : touch ? P.line.replace(/\bClick\b/g, "Tap") : P.line;
    more.href = link[0]; more.textContent = `More about ${/^(CNC|WGC)/.test(link[1]) ? link[1] : link[1].toLowerCase()}`;
    if (chips.dataset.of !== k) {
      chips.dataset.of = k; chips.textContent = ""; chips.setAttribute("aria-label", P.name);
      [P.all || "Overview", ...P.items.map((x) => x[0])].forEach((n, j) => { const b = mk("button", "", n); b.addEventListener("click", () => go(j ? `${k}:${j - 1}` : k)); chips.append(b); });
    }
    [...chips.children].forEach((b, j) => b.setAttribute("aria-pressed", String(j === i + 1)));
    const on = chips.children[i + 1]; if (chips.scrollWidth > chips.clientWidth) chips.scrollTo({ left: on.offsetLeft - 20, behavior: calm ? "auto" : "smooth" });
  };
  const setOf = (k) => (k === "room" || k === "office" ? k : ""); // each is its own set
  const ready = () => host.classList.contains("ready");
  async function go(id, focus) {
    let q = parse(id); if (!q) return false;
    if (q.k === "office" && q.i === 7) q = { k: "room", i: -1 };
    const { k, i } = q, was = here, show = PLACES[k].items[i]?.[5];
    if (show && !fx()) { leave(); document.getElementById(show[0]).scrollIntoView({ behavior: calm ? "auto" : "smooth" }); return true; }
    if (!ready() && !show) return false;
    const mine = ++turn;
    here = { k, i };
    if (!was) { try { history.pushState({ wgcWorld: true }, ""); } catch {} }
    if (scrollY > 4) scrollTo({ top: 0, behavior: "instant" });
    hero.classList.add("in-world"); hero.dataset.place = k; card.hidden = false; words(k, i);
    if (was?.k !== k) setPins(PLACES[k].items.flatMap((it, j) => (it[3] ? [{ id: `${k}:${j}`, p: it[3], name: it[0] }] : [])));
    if (fx()) openInfo(show, PLACES[k].items[i]?.[0]);
    back.textContent = k === "room" ? "Back to the offices" : "Back to the site";
    if (show) info.focus({ preventScroll: true }); else if (focus) title.focus({ preventScroll: true });
    window.wgcTrack?.("3d_place", { place: id });
    const cut = setOf(k) !== setOf(was?.k); // the rooms are sets of their own: go in and out through a short fade
    if (!cut || calm) { send(viewOf(k, i), cut); return true; }
    if (setOf(k) && !setOf(was?.k)) { send({ world: true, key: "world:door", t: [0, 9, 26], r: 0.16, az: 0.12, pol: 1.34, spots: [] }); await nap(620); if (mine !== turn) return true; }
    dip.classList.add("on"); await nap(300); if (mine !== turn) return true;
    send(viewOf(k, i), true); await nap(60); dip.classList.remove("on");
    return true;
  }
  async function leave() {
    if (!here) return;
    const was = here, mine = ++turn; here = null;
    hero.classList.remove("in-world"); delete hero.dataset.place; card.hidden = true; home(); if (fx()) openInfo(null);
    if (setOf(was.k) && !calm) { dip.classList.add("on"); await nap(300); if (mine !== turn) return; send(null, true); await nap(60); }
    else send(null, !!setOf(was.k));
    dip.classList.remove("on");
  }
  const close = () => { if (!here) return; if (history.state?.wgcWorld) history.back(); else leave(); };
  addEventListener("popstate", () => { leave(); }); // the browser's back button comes back to the site too
  const up = () => { if (here?.k === "room" || (here?.k === "office" && here.i >= 0)) go("office"); else close(); }; // one step out
  back.addEventListener("click", up); out.addEventListener("click", up); shut.addEventListener("click", close);
  ask.addEventListener("click", () => { if (!fx()) leave(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && here && $("#lightbox")?.hidden !== false) up(); });
  document.addEventListener("wgc:pick", (e) => go(e.detail));

  /* ---------- the menu, links and service buttons lead to the room that holds the section ---------- */
  const ROOMOF = { interiors: "room" };
  PLACES.office.items.forEach((it, i) => it[5]?.forEach((id) => { ROOMOF[id] = `office:${i}`; }));
  const open = (id) => { // true when the 3D took care of it
    if (!fx()) return false;
    if (id === "build" || id === "top") { if (here) close(); else scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }); return true; }
    const to = ROOMOF[id]; if (!to) return false;
    go(to).then(() => { const el = document.getElementById(id); if (el && info.contains(el) && el.offsetTop > 80) info.scrollTo({ top: el.offsetTop - 56 }); });
    return true;
  };
  window.wgcOpen = open;
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const a = e.target.closest?.("a[href*='#']"); if (!a || a.pathname !== location.pathname || a.host !== location.host) return;
    if (open(a.hash.slice(1))) e.preventDefault();
  });
  if (location.hash.length > 1) open(location.hash.slice(1)); // arriving from another page, such as /#start
  addEventListener("hashchange", () => open(location.hash.slice(1)));

  /* ---------- the same places from the page's own sections ---------- */
  const start = () => {
    if (!here) home(); // otherwise the names are already those of the room the visitor is in
    links();
  };
  const links = () => {
    hero.classList.add("can-enter");
    $$("[data-world]").forEach((el) => {
      const act = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; if (ready()) { e.preventDefault(); go(el.dataset.world, true); } };
      el.classList.add("goes-3d"); el.addEventListener("click", act);
      if (el.tagName !== "A") { el.tabIndex = 0; el.setAttribute("role", "button"); el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") act(e); }); }
    });
  };
  if (ready()) start(); else { const mo = new MutationObserver(() => { if (ready()) { mo.disconnect(); start(); } }); mo.observe(host, { attributes: true, attributeFilter: ["class"] }); }
})();

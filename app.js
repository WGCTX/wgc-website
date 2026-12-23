/* Western General Contracting website — interactions. No libraries. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const CFG = window.WGC_CONFIG || {};

  /* ---------- nav ---------- */
  const nav = $(".nav");
  const sticky = $(".sticky-cta");
  const startEl = $("#start"), zoomRun = $(".hero-run"); // the stretch of scroll that zooms the 3D
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    nav.classList.toggle("scrolled", scrollY > 30);
    // clientHeight, not innerHeight: on iPhone innerHeight changes as Safari's toolbar shrinks and grows
    const vh = document.documentElement.clientHeight, run = zoomRun ? zoomRun.offsetHeight - zoomRun.firstElementChild.offsetHeight : 0, start = startEl.getBoundingClientRect();
    sticky.classList.toggle("show", scrollY > run + vh * 0.8 && (start.top > vh || start.bottom < 0));
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
  $(".menu").addEventListener("click", (e) => {
    const open = nav.classList.toggle("open");
    e.currentTarget.setAttribute("aria-expanded", open);
  });
  $$(".links a").forEach((a) => a.addEventListener("click", () => nav.classList.remove("open")));

  /* ---------- reveal on scroll + counters ---------- */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add("in");
      io.unobserve(en.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  $$(".reveal").forEach((el, i) => { el.style.transitionDelay = `${(i % 3) * 80}ms`; io.observe(el); });

  // counters run when they scroll into view
  const countIO = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    countIO.unobserve(en.target);
    const el = en.target, to = +el.dataset.count, t0 = performance.now() + 200, dur = 1400;
    const tick = (t) => {
      const p = Math.min(1, Math.max(0, (t - t0) / dur));
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), { threshold: 0.6 });
  $$("[data-count]").forEach((el) => countIO.observe(el));

  /* ---------- build path: the building goes up step by step, on a loop until someone picks a step ---------- */
  const steps = $$(".step");
  const names = steps.map((s) => s.childNodes[1].textContent.trim());
  const descs = steps.map((s) => $("small", s).textContent.trim());
  const STEP_MS = 3800, HOLD_MS = 7500, NEXT_MS = 1800;
  let stage = 0, timer = null, userTouched = false;
  // with the 3D running, each step lasts as long as its construction schedule (the 3D says when it's done)
  const sim = () => { const h = $("#site3d"); return !!h && !h.classList.contains("no-webgl"); };
  const setStage = (n) => {
    stage = n;
    steps.forEach((s, i) => { s.classList.toggle("active", i === n); s.classList.toggle("done", i < n); });
    document.documentElement.dataset.stage = n;
    document.dispatchEvent(new CustomEvent("wgc:stage", { detail: n }));
    $("#stage-num").textContent = String(n + 1).padStart(2, "0");
    $("#stage-name").textContent = names[n];
    $("#step-desc").textContent = descs[n];
    // keep the active step visible when the row scrolls sideways (phones)
    const row = steps[n].closest(".steps");
    if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: steps[n].parentElement.offsetLeft - 16, behavior: "smooth" });
  };
  const advance = () => {
    if (userTouched || held) return;
    setStage(stage >= steps.length - 1 ? 0 : stage + 1);
    play();
  };
  const play = () => {
    clearTimeout(timer);
    timer = setTimeout(advance, sim() ? 60000 : stage >= steps.length - 1 ? HOLD_MS : STEP_MS); // fallback if the 3D is paused
  };
  // further down the page, a section can hold the building at the step it talks about (scenes.js); null hands it back
  let held = false;
  document.addEventListener("wgc:scene", (e) => {
    const n = e.detail;
    if (n === null) { if (held) { held = false; if (!userTouched) timer = setTimeout(advance, 3500); } return; } // that step is already built: move on
    held = true; clearTimeout(timer);
    if (n !== stage) setStage(n);
  });
  document.addEventListener("wgc:stage-done", (e) => {
    if (e.detail !== stage || userTouched || held) return;
    clearTimeout(timer);
    timer = setTimeout(advance, stage >= steps.length - 1 ? HOLD_MS : NEXT_MS);
  });
  // the 3D is big, so it loads after the page itself is up and the browser is idle
  const host = $("#site3d");
  const load3d = () => { const s = document.createElement("script"); s.type = "module"; s.src = host.dataset.src; s.onerror = () => host.classList.add("no-webgl"); document.body.append(s); };
  const soon = () => (window.requestIdleCallback ? requestIdleCallback(load3d, { timeout: 1500 }) : setTimeout(load3d, 300));
  if (document.readyState === "complete") soon(); else addEventListener("load", soon);
  steps.forEach((s) => s.addEventListener("click", () => { userTouched = true; clearTimeout(timer); setStage(+s.dataset.step); }));
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) setStage(steps.length - 1);
  else { setStage(0); play(); }

  /* ---------- gallery lightbox ---------- */
  const lb = $("#lightbox");
  $$(".gallery figure").forEach((f) => f.addEventListener("click", () => {
    $("img", lb).src = f.dataset.full; $("img", lb).alt = $("img", f).alt; lb.hidden = false;
  }));
  lb.addEventListener("click", () => { lb.hidden = true; });
  addEventListener("keydown", (e) => { if (e.key === "Escape") lb.hidden = true; });

  /* ---------- project wizard ---------- */
  const form = $("#wizard");
  const panes = $$(".wz-step", form);
  const dots = $$(".wz-dots li", form);
  const errBox = $("#wz-error");
  let at = 0;

  const SCOPE = {
    residential: ["Home addition / extension", "Complete renovation", "Kitchen remodel", "Bathroom remodel", "Outdoor living space", "Structural modification", "New home", "Other"],
    industrial: ["Warehouse / shop building", "Plant addition or changes", "Equipment pad / slab", "Loading dock / apron", "Mezzanine / platform", "Drains & utilities", "Metal roof / panels", "Other"],
    commercial: ["New building", "Building addition", "Commercial renovation", "Tenant improvement", "Hospitality construction", "Facility improvement", "Building maintenance", "Other"],
    historic: ["Building rehabilitation", "Architectural preservation", "Hotel restoration", "Interior reconstruction", "Modernize existing systems", "Other"],
    civil: ["Excavation & trenching", "Underground utilities", "Sanitary sewer", "Site preparation", "Foundations & flatwork", "Retaining walls", "Other"],
    structural: ["Structural framing", "Steel construction", "Timber construction", "Beam installation", "Roofing system", "Canopy / pergola", "Other"],
    fabrication: ["CNC machining / routing", "Custom cabinetry", "Architectural millwork", "Metal fabrication", "Architectural components", "Precision parts", "Other"],
  };
  const LABEL = { residential: "Residential construction", commercial: "Commercial construction", industrial: "Industrial construction", historic: "Historic restoration", civil: "Civil & infrastructure", structural: "Structural construction", fabrication: "Custom fabrication" };

  const renderScope = () => {
    const t = form.jobType.value || "commercial";
    $("#scope-chips").innerHTML = SCOPE[t]
      .map((s) => `<label><input type="checkbox" name="scope" value="${s}"><span>${s}</span></label>`).join("");
  };
  // the property follows the kind of job, unless the visitor picked one themselves
  let ownProperty = false;
  const syncProperty = () => { const t = form.jobType.value; if (!ownProperty) $(`input[name=propertyType][value=${["residential", "industrial", "historic"].includes(t) ? t : "commercial"}]`, form).checked = true; };
  form.addEventListener("change", (e) => { if (e.target.name === "propertyType") ownProperty = true; if (e.target.name === "jobType") { renderScope(); syncProperty(); setTimeout(() => go(1), 260); } });

  const size = $("#size"), sizeOut = $("#size-out");
  const showSize = () => { sizeOut.textContent = +size.value ? `${(+size.value).toLocaleString()} ft²` : "Not sure"; };
  size.addEventListener("input", showSize);

  // files
  let files = [];
  const MAX = 25 * 1024 * 1024;
  const drop = $("#drop"), list = $("#file-list");
  const fmt = (b) => b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB";
  const renderFiles = () => {
    list.innerHTML = "";
    files.forEach((f, i) => {
      const li = document.createElement("li");
      const thumb = f.type.startsWith("image/")
        ? Object.assign(document.createElement("img"), { src: URL.createObjectURL(f), alt: "" })
        : Object.assign(document.createElement("div"), { className: "ext", textContent: (f.name.split(".").pop() || "file").toUpperCase().slice(0, 4) });
      li.append(thumb);
      li.insertAdjacentHTML("beforeend", `<span class="nm"></span><small>${fmt(f.size)}</small><button type="button" aria-label="Remove">×</button>`);
      $(".nm", li).textContent = f.name;
      $("button", li).onclick = () => { files.splice(i, 1); renderFiles(); };
      list.append(li);
    });
  };
  const addFiles = (fl) => {
    const big = [];
    [...fl].forEach((f) => (f.size > MAX ? big.push(f.name) : files.push(f)));
    errBox.textContent = big.length ? `Too big (over 25 MB): ${big.join(", ")}` : "";
    renderFiles();
  };
  $("#files").addEventListener("change", (e) => { addFiles(e.target.files); e.target.value = ""; });
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => addFiles(e.dataTransfer.files));

  // validation per step
  const need = (step) => {
    const bad = [];
    $$("input[required]", step).forEach((i) => {
      const ok = i.type === "radio" ? !!form[i.name].value : i.checkValidity() && i.value.trim();
      i.classList.toggle("bad", !ok && i.type !== "radio");
      if (!ok) bad.push(i);
    });
    return bad;
  };
  const MSG = ["Pick the kind of job.", "", "Add the street address, city and a 5-digit ZIP.", "", "Add your name, phone and a valid email."];

  const go = (n) => {
    if (n > at) {
      const bad = need(panes[at]);
      if (bad.length) { errBox.textContent = MSG[at]; bad[0].focus?.(); return; }
    }
    errBox.textContent = "";
    at = Math.max(0, Math.min(panes.length - 1, n));
    panes.forEach((p, i) => p.classList.toggle("active", i === at));
    dots.forEach((d, i) => { d.classList.toggle("on", i === at); d.classList.toggle("done", i < at); });
    $(".progress .bar", form).style.width = `${((at + 1) / panes.length) * 100}%`;
    $("#back").style.visibility = at ? "visible" : "hidden";
    $("#next").innerHTML = at === panes.length - 1 ? "Send to WGC <span aria-hidden=\"true\">→</span>" : "Next <span aria-hidden=\"true\">→</span>";
    if (at === panes.length - 1) renderSummary();
    const top = form.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight * 0.5) form.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  $("#next").addEventListener("click", () => (at === panes.length - 1 ? submit() : go(at + 1)));
  $("#back").addEventListener("click", () => go(at - 1));
  form.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); $("#next").click(); }
  });

  // overview by trade: picking a trade swaps the overview
  const trades = $("#trades");
  if (trades) {
    const tabs = $$("[role=tab]", trades), list = $(".trade-tabs", trades);
    const pick = (t, focus) => {
      for (const x of tabs) {
        const on = x === t;
        x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1;
        document.getElementById(x.getAttribute("aria-controls")).classList.toggle("on", on);
      }
      if (focus) t.focus({ preventScroll: true });
      list.scrollTo({ left: t.offsetLeft - (list.clientWidth - t.offsetWidth) / 2, behavior: "smooth" }); // phones: keep the picked trade in view
    };
    trades.classList.add("live");
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => pick(t));
      t.addEventListener("keydown", (e) => {
        const n = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (n === undefined) return;
        e.preventDefault(); pick(tabs[(n + tabs.length) % tabs.length], true);
      });
    });
  }

  // service cards jump into the wizard pre-filled
  $$(".svc, .trade-go [data-type]").forEach((b) => b.addEventListener("click", () => {
    const r = $(`input[name=jobType][value=${b.dataset.type}]`, form);
    r.checked = true; renderScope(); syncProperty();
    if (!window.wgcOpen?.("start")) $("#start").scrollIntoView({ behavior: "smooth" });
    setTimeout(() => go(1), 500);
  }));

  /* ---------- the request: shaped for BuildOne (see INTAKE.md) ---------- */
  const WORK_TYPE = { residential: "remodel", commercial: "renovation", industrial: "renovation", historic: "restoration", civil: "new_construction", structural: "remodel", fabrication: "remodel" };
  const BUILDING = { residential: "residential", multifamily: "residential", commercial: "commercial", hospitality: "commercial", religious: "commercial", historic: "commercial", industrial: "industrial" };
  const val = (n) => (form[n]?.value || "").trim();

  const buildRequest = () => {
    const t = val("jobType");
    const scope = $$("input[name=scope]:checked", form).map((i) => i.value);
    const address = { street: val("street"), city: val("city"), state: val("state") || "TX", zip: val("zip") };
    const oneLine = `${address.street}, ${address.city}, ${address.state} ${address.zip}`;
    const sqft = +size.value || null;
    const desc = [
      `${LABEL[t]}${scope.length ? ": " + scope.join(", ") : ""}.`,
      sqft ? `About ${sqft.toLocaleString()} sq ft.` : "",
      val("description"),
    ].filter(Boolean).join(" ");
    const ref = "WEB-" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
    const q = new URLSearchParams(location.search);
    let firstTouch = null;
    try { firstTouch = JSON.parse(sessionStorage.wgcLand); } catch {}
    return {
      schema: "buildone.intake/v1",
      requestId: ref,
      source: "website",
      site: CFG.site || location.hostname,
      submittedAt: new Date().toISOString(),
      client: { name: val("name"), company: val("company") || null, phone: val("phone"), email: val("email"), contactPref: val("contactPref"), address: oneLine },
      project: {
        name: `${val("company") || val("name").split(" ").slice(-1)[0] || "Website"} – ${LABEL[t]}`,
        jobType: t,
        workType: WORK_TYPE[t],
        buildingType: BUILDING[val("propertyType")] || "commercial",
        propertyType: val("propertyType"),
        scope,
        sizeSqft: sqft,
        description: desc,
        customerNotes: val("description"),
        address,
        addressLine: oneLine,
        timeline: val("timeline"),
        emergency: val("timeline") === "emergency",
        budgetRange: val("budget"),
        status: "lead",
      },
      attachments: files.map((f) => ({ name: f.name, size: f.size, type: f.type || "application/octet-stream" })),
      meta: { page: location.href.split("#")[0], referrer: document.referrer || null, utm: Object.fromEntries([...q].filter(([k]) => k.startsWith("utm_"))), firstTouch },
    };
  };

  const TIMELINE = { emergency: "EMERGENCY", asap: "As soon as possible", "1-3mo": "1–3 months", "3-6mo": "3–6 months", planning: "Just planning" };
  const BUDGET = { "under-25k": "Under $25k", "25-100k": "$25k–100k", "100-500k": "$100k–500k", "500k-plus": "$500k+", unsure: "Not sure yet" };

  const renderSummary = () => {
    const r = buildRequest(), p = r.project;
    const rows = [
      ["Service", LABEL[p.jobType]], ["Where", `${p.address.street || "—"}, ${p.address.city}`],
      ["Start", TIMELINE[p.timeline]], ["Size", p.sizeSqft ? p.sizeSqft.toLocaleString() + " ft²" : "Not sure"],
      ["Files", files.length || "None"], ["Budget", BUDGET[p.budgetRange] || "—"],
    ];
    $("#summary").replaceChildren(...rows.map(([k, v]) => {
      const d = document.createElement("div"), b = document.createElement("b");
      d.textContent = k; b.textContent = v; d.append(b); return d;
    }));
  };

  const toEmailBody = (r) => {
    const p = r.project, c = r.client;
    return [
      `New project request ${r.requestId} from the website`,
      ``,
      `Service: ${LABEL[p.jobType]} (${p.propertyType})`,
      p.scope.length ? `Scope: ${p.scope.join(", ")}` : null,
      p.sizeSqft ? `Size: about ${p.sizeSqft} sq ft` : null,
      p.customerNotes ? `Notes: ${p.customerNotes}` : null,
      `Address: ${p.addressLine}`,
      `Start: ${TIMELINE[p.timeline]}`,
      `Budget: ${BUDGET[p.budgetRange]}`,
      ``,
      `Name: ${c.name}`, c.company ? `Company: ${c.company}` : null, `Phone: ${c.phone}`, `Email: ${c.email}`, `Best way to reach: ${c.contactPref}`,
      r.attachments.length ? `\nFiles to attach (${r.attachments.length}): ${r.attachments.map((a) => a.name).join(", ")}` : null,
    ].filter((l) => l !== null).join("\n");
  };

  const submit = async () => {
    const bad = need(panes[at]);
    if (bad.length) { errBox.textContent = MSG[at]; bad[0].focus(); return; }
    if (form.company_website.value) return; // bot trap
    const r = buildRequest();
    const btn = $("#next");
    btn.disabled = true; btn.textContent = "Sending…";
    errBox.textContent = "";
    let sentByEmail = false;
    try {
      if (CFG.intakeUrl) {
        const fd = new FormData();
        fd.append("request", JSON.stringify(r));
        files.forEach((f) => fd.append("files", f, f.name));
        const res = await fetch(CFG.intakeUrl, { method: "POST", body: fd });
        if (!res.ok) throw new Error("HTTP " + res.status);
      } else {
        const subject = `${r.project.emergency ? "EMERGENCY – " : ""}Proposal request ${r.requestId}: ${LABEL[r.project.jobType]}`;
        location.href = `mailto:${CFG.fallbackEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(toEmailBody(r))}`;
        sentByEmail = true;
      }
    } catch (e) {
      btn.disabled = false; btn.innerHTML = "Try again →";
      errBox.textContent = "That didn't go through. Please try again, or call (915) 494-5074.";
      return;
    }
    $("#done-ref").textContent = r.requestId;
    window.wgcTrack?.(sentByEmail ? "request_email_opened" : "request_submitted", { service: r.project.jobType, budget: r.project.budgetRange, timeline: r.project.timeline });
    if (sentByEmail) {
      $("#done-title").textContent = "One last step: press Send in your email.";
      $("#done-wa").href = "https://wa.me/19154945074?text=" + encodeURIComponent(toEmailBody(r));
      $("#done-alt").hidden = false;
      $("#done-msg").textContent = files.length
        ? "Your email app opened with everything filled in. Press Send there, and attach your photos/plans to that email."
        : "Your email app opened with everything filled in. Press Send there and we'll reach out to set up a site visit.";
    }
    panes.forEach((p) => p.classList.remove("active"));
    errBox.textContent = "";
    $("#wz-done").hidden = false;
    form.classList.add("sent");
  };

  // links from the service pages arrive as /?service=historic#start with that service picked
  const want = new URLSearchParams(location.search).get("service");
  if (SCOPE[want]) form.jobType.value = want;
  renderScope(); syncProperty(); showSize();
})();

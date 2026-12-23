/* Western General Contracting website — scrolling zooms the 3D in and out. No libraries.
   Runs before app.js. Everything here is an extra: without scripts, or when the visitor asks their
   device for less motion, the page is the plain layout with nothing hidden. */
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // no 3D on this device: there is nothing to zoom, so keep the plain layout
  try { const gl = document.createElement("canvas").getContext("webgl2"); if (!gl) return; gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { return; }
  const $ = (s, el = document) => el.querySelector(s);
  const root = document.documentElement;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const soft = (k) => k * k * (3 - 2 * k);
  root.classList.add("fx");

  /* ---------- the opening screen: it holds still while the scroll moves the camera in ----------
     Scrolling down zooms in, scrolling up zooms out. It is the whole page: the information opens from inside the 3D (world.js). */
  const hero = $(".hero"), run3d = $(".hero-run");
  const hint = $(".hint-text"); if (hint) hint.textContent = "Scroll to zoom, drag to turn, click a place";
  let far = 1;
  const measure = () => { far = Math.max(1, run3d.offsetHeight - hero.offsetHeight); };
  new ResizeObserver(() => { measure(); ask(); }).observe(hero);
  addEventListener("resize", measure); measure();
  const draw = (r) => {
    const z = clamp(-r.top / far), g = innerWidth > 640 && !window.wgcWorld?.() ? clamp(z / 0.5) : 0; // the words clear the way in the first half
    window.wgcZoom = z; window.wgcLeave = soft(g);
    hero.style.setProperty("--g", g.toFixed(4)); hero.classList.toggle("words-gone", g > 0.66);
  };
  let sent = "", stage;
  const point = (r) => {
    const v = r.bottom < 2 ? { off: true, key: "off" } : window.wgcWorld?.() ?? null; // scrolled past: stop drawing. Else wherever the visitor has gone (world.js)
    const key = v ? v.key : "hero";
    if (key === sent) return;
    sent = key; window.wgcView = v;
    if (!v?.off) { const n = v?.stage ?? null; if (n !== stage) { stage = n; document.dispatchEvent(new CustomEvent("wgc:scene", { detail: n })); } }
    document.dispatchEvent(new CustomEvent("wgc:view", { detail: v }));
  };

  let queued = false;
  const run = () => { queued = false; const r = run3d.getBoundingClientRect(); draw(r); point(r); };
  window.wgcPoint = run;
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  addEventListener("load", ask);
  document.addEventListener("DOMContentLoaded", run); // after app.js is listening
})();

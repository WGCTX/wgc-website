/* Conversion and speed tracking. Does nothing until a Google Analytics 4 ID is set in config.js (ga4),
 * and stays off for visitors who send Do Not Track or Global Privacy Control.
 * Never sends names, phone numbers, addresses, emails or form answers.
 * Mark as "key events" in GA4: request_submitted, request_email_opened, phone_call, email_click,
 * whatsapp_click, bid_invitation, subcontractor_inquiry. */
(() => {
  // the page a visitor arrived on and where they came from: goes with their request, so a lead can be tied to a search
  try {
    if (!sessionStorage.wgcLand) sessionStorage.wgcLand = JSON.stringify({ landing: location.pathname, referrer: document.referrer.split("?")[0] || null, utm: Object.fromEntries([...new URLSearchParams(location.search)].filter(([k]) => k.startsWith("utm_"))) });
  } catch {}

  const id = (window.WGC_CONFIG || {}).ga4;
  const off = !id || navigator.globalPrivacyControl || navigator.doNotTrack === "1";
  if (!off) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag("js", new Date());
    gtag("config", id, { allow_google_signals: false });
    addEventListener("load", () => { const s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id); document.head.append(s); });
  }
  const send = (name, params = {}) => { if (!off) gtag("event", name, { ...params, transport_type: "beacon" }); };
  window.wgcTrack = send;

  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a) return;
    const h = a.getAttribute("href");
    if (a.dataset.track) send(a.dataset.track);
    else if (h.startsWith("tel:")) send("phone_call");
    else if (h.startsWith("mailto:")) send("email_click");
    else if (h.includes("wa.me/")) send("whatsapp_click");
  });
  if (off) return;

  // Core Web Vitals from real visits (LCP, CLS, and the slowest interaction as an INP estimate)
  const v = { LCP: 0, CLS: 0, INP: 0 };
  const watch = (type, fn, opt = {}) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...opt }); } catch {} };
  watch("largest-contentful-paint", (e) => { v.LCP = e.startTime; });
  watch("layout-shift", (e) => { if (!e.hadRecentInput) v.CLS += e.value; });
  watch("event", (e) => { if (e.interactionId) v.INP = Math.max(v.INP, e.duration); }, { durationThreshold: 40 });
  let sent = false;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || sent) return;
    sent = true;
    for (const k in v) if (v[k] || k === "CLS") send("web_vitals", { metric_name: k, metric_value: k === "CLS" ? +v[k].toFixed(3) : Math.round(v[k]) });
  });
})();

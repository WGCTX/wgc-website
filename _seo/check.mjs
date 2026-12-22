// SEO and safety checks. Exits with an error if anything would hurt search or leak something private.
//   node _seo/check.mjs            the site in this folder (runs before every push)
//   node _seo/check.mjs --links    also tests every outside link
//   node _seo/check.mjs --live     checks what is really online right now
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { SITE } from "./site.mjs";
import { SERVICES } from "./services.mjs";
import { AREAS } from "./areas.mjs";
import { GUIDES } from "./guides.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const bad = [], warn = [];
const arg = (a) => process.argv.includes(a);
const pool = async (items, n, fn) => { const q = [...items]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); };
const get = (u, o = {}) => fetch(u, { signal: AbortSignal.timeout(15000), headers: { "user-agent": "Mozilla/5.0 (site check)" }, ...o });
const sitemap = [...readFileSync(join(ROOT, "sitemap.xml"), "utf8").matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);

if (arg("--live")) {
  await pool(sitemap, 8, async (u) => {
    try {
      const r = await get(u, { redirect: "manual" }), h = await r.text();
      if (r.status !== 200) bad.push(`${u}: HTTP ${r.status}`);
      else if (/name="robots" content="noindex/.test(h)) bad.push(`${u}: noindex is on`);
      else if (!h.includes(`rel="canonical" href="${u}"`)) bad.push(`${u}: wrong or missing canonical`);
    } catch (e) { bad.push(`${u}: ${e.message}`); }
  });
  for (const [p, want] of [["/robots.txt", 200], ["/sitemap.xml", 200], ["/llms.txt", 200], ["/no-such-page-xyz", 404], ["/INTAKE.md", 404], ["/README.md", 404], ["/_seo/site.mjs", 404]]) {
    const r = await get(SITE.url + p).catch((e) => ({ status: e.message }));
    if (r.status !== want) bad.push(`${p}: HTTP ${r.status}, expected ${want}`);
  }
} else {
  const files = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (/^[._]|^(vendor|assets|node_modules)$/.test(e.name)) continue; const f = join(d, e.name); e.isDirectory() ? walk(f) : e.name.endsWith(".html") && files.push(f); } };
  walk(ROOT);
  const pages = new Map(), seen = { title: new Map(), desc: new Map(), h1: new Map() }, ext = new Map();
  const strip = (h) => h.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&\w+;/g, " ").replace(/\s+/g, " ").trim();
  for (const f of files) {
    const rel = "/" + relative(ROOT, f).replace(/\\/g, "/"), path = rel.replace(/index\.html$/, "");
    pages.set(path, { h: readFileSync(f, "utf8"), ids: null });
  }
  for (const [path, p] of pages) {
    const { h } = p, one = (re) => h.match(re)?.[1], err = (m) => bad.push(`${path}: ${m}`);
    p.ids = new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    if (/http-equiv="refresh"/.test(h)) continue;
    const title = one(/<title>(.*?)<\/title>/), desc = one(/<meta name="description" content="(.*?)">/), noindex = /name="robots" content="noindex/.test(h);
    const plain = (s) => s?.replace(/&amp;/g, "&").replace(/&quot;/g, '"');
    if (!title) err("no title"); else if (plain(title).length > 65) err(`title is ${plain(title).length} characters (max 65)`);
    if (!desc) err("no description"); else if (!noindex && (plain(desc).length > 165 || plain(desc).length < 70)) err(`description is ${plain(desc).length} characters (70-165)`);
    const h1 = [...h.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)]; if (h1.length !== 1) err(`${h1.length} H1 headings`);
    let last = 0; for (const m of h.matchAll(/<h([1-6])[\s>]/g)) { if (last && +m[1] > last + 1) { err(`heading jumps from H${last} to H${m[1]}`); break; } last = +m[1]; }
    if (!noindex) {
      for (const [k, v] of [["title", title], ["desc", desc], ["h1", h1[0]?.[1]]]) { if (seen[k].has(v)) err(`same ${k} as ${seen[k].get(v)}`); seen[k].set(v, path); }
      if (one(/rel="canonical" href="(.*?)"/) !== SITE.url + path) err("canonical does not match its address");
      if (!sitemap.includes(SITE.url + path)) err("not in the sitemap");
      for (const t of ["og:title", "og:image", "og:description"]) if (!h.includes(`property="${t}"`)) err(`no ${t}`);
      const img = one(/property="og:image" content="(.*?)"/)?.replace(SITE.url, ""); if (img && !existsSync(join(ROOT, img))) err(`share image missing: ${img}`);
      const words = strip(h.match(/<main[\s\S]*<\/main>/)?.[0] || h).split(" ").length; p.words = words;
      if (/^\/(services|service-areas|guides|projects)\/.+/.test(path) && words < 450) err(`only ${words} words: too thin to publish`);
    } else if (sitemap.includes(SITE.url + path)) err("noindex page is in the sitemap");
    const blocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    if (!noindex && !blocks.length) err("no structured data");
    for (const b of blocks) try {
      const g = JSON.parse(b[1])["@graph"], ids = new Set(g.map((n) => n["@id"]));
      const need = { GeneralContractor: ["name", "url", "telephone", "address", "logo"], Article: ["headline", "author", "image", "publisher"], Service: ["name", "provider"], BreadcrumbList: ["itemListElement"], FAQPage: ["mainEntity"], ImageObject: ["contentUrl"] };
      for (const n of g) { for (const k of need[n["@type"]] || []) if (!n[k]) err(`structured data: ${n["@type"]} has no ${k}`); if (n["@type"] === "FAQPage") for (const q of n.mainEntity) if (!strip(h).replace(/\s/g, "").includes(q.name.replace(/&/g, " ").replace(/\s/g, "").slice(0, 60)) && !q.name.includes('"') && !q.name.includes("&")) err(`FAQ in data but not on the page: ${q.name}`); }
      if (!ids.has(SITE.url + "/#organization")) err("structured data has no company");
      if (/aggregateRating|"Review"/.test(b[1])) err("reviews or ratings in structured data: only allowed with real, displayed reviews");
    } catch (e) { err("structured data is not valid JSON: " + e.message); }
    for (const m of h.matchAll(/<img\b[^>]*>/g)) { if (!/\salt="/.test(m[0])) err("image without alt text: " + m[0].slice(0, 80)); }
    // unverified claims never go out by accident
    if (!SITE.credentials.length) for (const re of [/\b(fully |licensed and |licensed & )insured\b/i, /\bbonded and\b/i, /\baward[- ]winning\b/i, /\b(#1|number one|top[- ]rated|best) (general )?contractor/i, /\b\d+ (five|5)[- ]star/i, /\bfinancing\b/i]) if (re.test(strip(h))) err(`unconfirmed claim: "${strip(h).match(re)[0]}"`);
  }
  // links
  for (const [path, p] of pages) for (const m of p.h.replace(/<script[\s\S]*?<\/script>/g, "").matchAll(/\s(?:href|src|data-src|data-full)="([^"]*)"/g)) {
    const u = m[1].replace(/&amp;/g, "&");
    if (/^(mailto:|tel:|data:)/.test(u) || !u) continue;
    if (/^https?:/.test(u) && !u.startsWith(SITE.url)) { ext.set(u, path); continue; }
    const url = new URL(u, SITE.url + path), to = pages.get(url.pathname);
    if (to) { if (url.hash.length > 1 && !to.ids.has(url.hash.slice(1))) bad.push(`${path}: link to missing section ${u}`); }
    else if (!existsSync(join(ROOT, decodeURIComponent(url.pathname))) || statSync(join(ROOT, url.pathname)).isDirectory()) bad.push(`${path}: broken link ${u}`);
    if (to && url.pathname !== path) (to.from ??= new Set()).add(path);
  }
  for (const u of sitemap) { const p = pages.get(u.replace(SITE.url, "")); if (!p) bad.push(`sitemap lists a page that does not exist: ${u}`); else if (!p.from?.size) bad.push(`${u}: no page links to it`); }
  // one page per search phrase, and no near-copies
  const kw = new Map(); for (const x of [...SERVICES, ...AREAS, ...GUIDES]) { if (!x.kw) bad.push(`${x.slug}: no main search phrase (kw)`); if (kw.has(x.kw)) bad.push(`"${x.kw}" is the main phrase of both ${x.slug} and ${kw.get(x.kw)}`); kw.set(x.kw, x.slug); }
  const shingles = (h) => { const w = strip(h.match(/<main[\s\S]*<\/main>/)?.[0] || "").toLowerCase().split(" "), s = new Set(); for (let i = 0; i + 5 <= w.length; i++) s.add(w.slice(i, i + 5).join(" ")); return s; };
  const list = [...pages].filter(([k]) => /^\/(services|service-areas|guides)\/.+/.test(k)).map(([k, p]) => [k, shingles(p.h)]); let top = 0;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { let n = 0; for (const x of list[i][1]) if (list[j][1].has(x)) n++; const r = n / Math.min(list[i][1].size, list[j][1].size); top = Math.max(top, r); if (r > 0.35) bad.push(`${list[i][0]} and ${list[j][0]} are ${Math.round(r * 100)}% the same`); }
  // drafts and private files stay out
  for (const a of AREAS) if ((a.status !== "live" || (a.needsLicense && !SITE.nmLicense)) && pages.has(`/service-areas/${a.slug}/`)) bad.push(`draft area is published: ${a.slug}`);
  for (const f of readdirSync(ROOT)) if (/^\.env|\.(pem|key|sql|xlsx?|docx?)$/i.test(f)) bad.push(`private-looking file in the public folder: ${f}`);
  if (!/^exclude:[\s\S]*INTAKE\.md/m.test(readFileSync(join(ROOT, "_config.yml"), "utf8"))) bad.push("_config.yml no longer hides INTAKE.md");
  if (/Disallow:\s*\/\s*$/m.test(readFileSync(join(ROOT, "robots.txt"), "utf8"))) bad.push("robots.txt blocks the whole site");
  if (arg("--links")) await pool(ext, 10, async ([u, from]) => { if (/fonts\.g|wa\.me/.test(u)) return; try { const r = await get(u); if (r.status === 404 || r.status === 410) bad.push(`${from}: outside link is dead (${r.status}) ${u}`); else if (!r.ok) warn.push(`${u}: HTTP ${r.status} (may only block scripts)`); } catch (e) { warn.push(`${u}: ${e.message}`); } });
  const w = [...pages].filter(([, p]) => p.words).map(([k, p]) => [p.words, k]).sort((a, b) => a[0] - b[0]);
  console.log(`${pages.size} pages, ${sitemap.length} in sitemap. Shortest: ${w.slice(0, 3).map(([n, k]) => `${k} ${n}w`).join(", ")}. Most alike pair: ${Math.round(top * 100)}%.`);
}
warn.forEach((m) => console.log("note  " + m));
if (bad.length) { bad.forEach((m) => console.error("FAIL  " + m)); console.error(`\n${bad.length} problem(s).`); process.exitCode = 1; } else console.log("All SEO checks passed.");

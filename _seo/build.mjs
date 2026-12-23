// Builds every SEO page of the site from the data files in this folder. No packages needed.
//   node _seo/build.mjs
// Makes: service, area, project and guide pages, about/contact/privacy, 404, sitemap.xml, robots.txt,
// llms.txt, redirects, and fills the marked blocks in index.html (head tags, structured data, links, footer).
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { SITE, REDIRECTS } from "./site.mjs";
import { SERVICES } from "./services.mjs";
import { AREAS } from "./areas.mjs";
import { PROJECTS } from "./projects.mjs";
import { GUIDES } from "./guides.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const P = (...a) => join(ROOT, ...a);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const sha = (s, n = 8) => createHash("sha1").update(s).digest("hex").slice(0, n);
const today = new Date().toLocaleDateString("en-CA");
const ORG = SITE.url + "/#organization";

/* ---------- what is allowed to publish ---------- */
const areas = AREAS.filter((a) => a.status === "live" && (a.needsLicense !== "NM" || SITE.nmLicense));
const STUDY = ["completed", "challenge", "approach", "engineering", "materials", "quality", "result", "photos"];
const cases = PROJECTS.filter((p) => p.approved);
for (const p of cases) {
  const missing = STUDY.filter((k) => !p.study?.[k]?.length);
  if (missing.length) throw new Error(`Project "${p.slug}" is approved but missing: ${missing.join(", ")}`);
}
const svc = (s) => SERVICES.find((x) => x.slug === s) ?? (() => { throw new Error("Unknown service " + s); })();
const guide = (s) => GUIDES.find((x) => x.slug === s) ?? (() => { throw new Error("Unknown guide " + s); })();
const project = (s) => PROJECTS.find((x) => x.slug === s) ?? (() => { throw new Error("Unknown project " + s); })();

/* ---------- 3D bundle: tree-shaken and minified when esbuild is on this computer ---------- */
const esbuild = [P("node_modules/esbuild/bin/esbuild"), P("../buildone/node_modules/esbuild/bin/esbuild")].find(existsSync);
if (esbuild) {
  execFileSync(process.execPath, [esbuild, P("site3d.js"), "--bundle", "--minify", "--format=esm", "--target=es2022", "--legal-comments=eof", "--log-level=warning", "--outfile=" + P("site3d.min.js")], { stdio: "inherit" });
} else console.warn("esbuild not found: site3d.min.js was not rebuilt");
// line endings are normalised so the version is the same on every computer
const ver = (f) => sha(readFileSync(P(f), "utf8").replace(/\r\n/g, "\n"));

/* ---------- shared pieces ---------- */
const link = (href, text) => `<a href="${href}">${text}</a>`;
const inline = (s) => esc(s).replace(/&quot;/g, '"').replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, h) => link(h, t));
const ul = (a) => `<ul>${a.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`;
const pic = (name, alt, sizes, cls = "", eager = false) => `<picture${cls ? ` class="${cls}"` : ""}>${["avif", "webp"].map((t) => `<source type="image/${t}" srcset="/assets/img/${name}-640.${t} 640w, /assets/img/${name}-1080.${t} 1080w" sizes="${sizes}">`).join("")}<img src="/assets/${name}.jpg" alt="${esc(alt)}" width="${IMG[name][0]}" height="${IMG[name][1]}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></picture>`;
const IMG = { "job-site": [1080, 636], "job-crew": [1440, 928], "job-tunnel": [1600, 1067] };
const PHOTO = {
  "job-site": "Two crew members in hard hats reviewing plans on a job site",
  "job-crew": "Crew in hard hats and safety vests at a site safety briefing",
  "job-tunnel": "Worker standing in a large pipe inside a shored trench",
};
const photoFor = (s) => (s.group === "Infrastructure" ? "job-tunnel" : s.group === "Management" || s.form === "commercial" || s.form === "industrial" || s.form === "historic" ? "job-site" : "job-crew");

const footer = () => `<footer class="footer" id="contact">
  <div class="wrap foot-grid">
    <div class="foot-brand">
      <img src="/assets/img/logo-112.webp" alt="" width="56" height="54" loading="lazy">
      <p class="foot-name"><b>Western</b><small>General Contracting</small></p>
      <p>El Paso, Texas</p>
      <p><a href="tel:${SITE.phone}">${SITE.phoneText}</a><a href="mailto:${SITE.email}">${SITE.email}</a><a href="https://wa.me/${SITE.phone.slice(1)}" target="_blank" rel="noopener">Message us on WhatsApp</a></p>
    </div>
    <nav aria-label="Services"><p class="foot-h">Services</p>${SERVICES.map((s) => link(`/services/${s.slug}/`, esc(s.name))).join("")}</nav>
    <nav aria-label="Service areas and guides"><p class="foot-h">Service areas</p>${areas.map((a) => link(`/service-areas/${a.slug}/`, esc(a.name))).join("")}<p class="foot-h">Guides</p>${GUIDES.map((g) => link(`/guides/${g.slug}/`, esc(g.name))).join("")}</nav>
    <nav aria-label="Company"><p class="foot-h">Company</p>${link("/projects/", "Projects")}${link("/about/", "About WGC")}${link("/contact/", "Contact")}${link("/contact/#bids", "Bid invitations")}${link("/contact/#subcontractors", "Subcontractors")}${link("/privacy/", "Privacy")}<a href="/#start" class="btn btn-primary">Request a proposal</a></nav>
  </div>
  <div class="wrap legal">© ${today.slice(0, 4)} ${SITE.legalName || SITE.name}. All rights reserved.</div>
</footer>`;

const header = (path) => {
  const on = (h) => (path.startsWith(h) ? ' aria-current="page"' : "");
  return `<a class="skip" href="#main">Skip to content</a>
<header class="nav scrolled" id="top">
  <a class="brand" href="/" aria-label="${SITE.name} home">
    <img src="/assets/img/logo-112.webp" alt="" width="40" height="39">
    <span><b>Western</b><small>General Contracting</small></span>
  </a>
  <nav class="links" aria-label="Main">
    ${[["/services/", "Services"], ["/projects/", "Projects"], ["/service-areas/", "Service areas"], ["/guides/", "Guides"], ["/about/", "About"], ["/contact/", "Contact"]].map(([h, t]) => `<a href="${h}"${on(h)}>${t}</a>`).join("\n    ")}
  </nav>
  <a class="phone" href="tel:${SITE.phone}">${SITE.phoneText}</a>
  <a class="btn btn-primary" href="/#start">Request a proposal</a>
  <button class="menu" aria-label="Open menu" aria-expanded="false"><span></span><span></span></button>
</header>`;
};

/* ---------- structured data ---------- */
const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v === null || (Array.isArray(v) && !v.length) ? undefined : v)));
const org = clean({
  "@type": "GeneralContractor", "@id": ORG, name: SITE.name, legalName: SITE.legalName, alternateName: SITE.shortName,
  url: SITE.url + "/", description: SITE.description, telephone: SITE.phone, email: SITE.email,
  logo: { "@type": "ImageObject", url: SITE.url + "/assets/logo.png", width: 372, height: 359 }, image: SITE.url + "/assets/img/og.jpg",
  address: { "@type": "PostalAddress", streetAddress: SITE.street, addressLocality: SITE.city, addressRegion: SITE.region, postalCode: SITE.zip, addressCountry: SITE.country },
  openingHours: SITE.hours, foundingDate: SITE.founded, sameAs: SITE.social,
  areaServed: SITE.areasServed.map((n) => ({ "@type": n.includes("County") ? "AdministrativeArea" : "City", name: `${n}, TX` })),
  hasCredential: SITE.credentials.map((c) => ({ "@type": "EducationalOccupationalCredential", name: c.name, identifier: c.id })),
  hasOfferCatalog: { "@type": "OfferCatalog", name: "Construction services", itemListElement: SERVICES.map((s) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: s.name, url: `${SITE.url}/services/${s.slug}/` } })) },
});
const website = { "@type": "WebSite", "@id": SITE.url + "/#website", url: SITE.url + "/", name: SITE.name, inLanguage: "en-US", publisher: { "@id": ORG } };
const crumbLd = (c) => ({ "@type": "BreadcrumbList", itemListElement: c.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE.url + href })) });
const faqLd = (faq) => ({ "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
const ld = (graph) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;

/* ---------- head tags: one place for titles, canonical, sharing and verification ---------- */
const head = ({ path, title, desc, type = "website", noindex, graph, image = "/assets/img/og.jpg", published, updated }) => {
  const full = title.length <= 38 ? `${title} | ${SITE.name}` : title.length <= 54 ? `${title} | WGC` : title;
  return [
    `<title>${esc(full)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    noindex ? `<meta name="robots" content="noindex">` : `<meta name="robots" content="index,follow,max-image-preview:large">\n<link rel="canonical" href="${SITE.url}${path}">`,
    SITE.googleVerify && path === "/" ? `<meta name="google-site-verification" content="${esc(SITE.googleVerify)}">` : "",
    SITE.bingVerify && path === "/" ? `<meta name="msvalidate.01" content="${esc(SITE.bingVerify)}">` : "",
    `<meta property="og:type" content="${type}">`, `<meta property="og:site_name" content="${SITE.name}">`, `<meta property="og:locale" content="en_US">`,
    `<meta property="og:title" content="${esc(title)}">`, `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${SITE.url}${path}">`, `<meta property="og:image" content="${SITE.url}${image}">`,
    image.endsWith("og.jpg") ? `<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="3D rendering of a Western General Contracting building">` : "",
    published ? `<meta property="article:published_time" content="${published}">\n<meta property="article:modified_time" content="${updated}">` : "",
    `<meta name="twitter:card" content="summary_large_image">`,
    `<link rel="icon" href="/assets/img/icon-48.png" sizes="48x48">`, `<link rel="apple-touch-icon" href="/assets/img/icon-180.png">`,
    `<meta name="theme-color" content="#141618">`,
    graph ? ld(graph) : "",
  ].filter(Boolean).join("\n");
};
const FONT = "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=Inter:wght@400;500;600;700&display=swap";
const fonts = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(FONT)}" media="print" onload="this.media='all'">
<noscript><link rel="stylesheet" href="${esc(FONT)}"></noscript>`;

/* ---------- page writer ---------- */
const stampFile = P("_seo/lastmod.json");
const stamps = existsSync(stampFile) ? JSON.parse(readFileSync(stampFile, "utf8")) : {};
const pages = [], nextStamps = {};
const stamp = (path, content) => { // the sitemap date only moves when a page's own content does
  const h = sha(content, 12), old = stamps[path];
  return (nextStamps[path] = old?.h === h ? old : { h, d: today }).d;
};
const page = (o) => {
  const crumbs = o.crumbs ? [["Home", "/"], ...o.crumbs, [o.crumb, o.path]] : null;
  const wp = { "@type": o.pageType || "WebPage", "@id": SITE.url + o.path + "#webpage", url: SITE.url + o.path, name: o.title, description: o.desc, inLanguage: "en-US", isPartOf: { "@id": SITE.url + "/#website" }, about: { "@id": ORG } };
  const graph = o.noindex ? null : [org, website, wp, ...(crumbs ? [crumbLd(crumbs)] : []), ...(o.ld || []), ...(o.faq?.length ? [faqLd(o.faq)] : [])];
  const nav = crumbs ? `<nav class="crumbs" aria-label="Breadcrumb"><ol>${crumbs.map(([t, h], i) => `<li>${i === crumbs.length - 1 ? `<span aria-current="page">${esc(t)}</span>` : link(h, esc(t))}</li>`).join("")}</ol></nav>` : "";
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${head({ ...o, graph })}
${fonts}
<link rel="stylesheet" href="/styles.css?v=${ver("styles.css")}">
<link rel="stylesheet" href="/pages.css?v=${ver("pages.css")}">
</head>
<body class="page">
${header(o.path)}
<main id="main">
<section class="p-hero"><div class="wrap">${nav}
${o.eyebrow ? `<p class="eyebrow">${esc(o.eyebrow)}</p>` : ""}<h1>${esc(o.h1)}</h1>
${o.intro ? `<p class="lead">${inline(o.intro)}</p>` : ""}${o.meta || ""}${o.cta === false ? "" : cta(o.form)}</div></section>
${o.body}
</main>
${footer()}
<script src="/config.js?v=${ver("config.js")}" defer></script>
<script src="/track.js?v=${ver("track.js")}" defer></script>
<script src="/pages.js?v=${ver("pages.js")}" defer></script>
</body>
</html>
`;
  const file = o.file || o.path.slice(1) + "index.html";
  mkdirSync(dirname(P(file)), { recursive: true });
  writeFileSync(P(file), html);
  if (!o.noindex) pages.push({ path: o.path, title: o.title, desc: o.desc, lastmod: stamp(o.path, o.title + o.desc + o.h1 + (o.intro || "") + o.body) });
};
const cta = (form) => `<div class="hero-cta"><a class="btn btn-primary btn-lg" href="/${form ? `?service=${form}` : ""}#start">Request a proposal <span aria-hidden="true">→</span></a><a class="btn btn-ghost btn-lg" href="tel:${SITE.phone}">Call ${SITE.phoneText}</a></div>`;
const sec = (title, inner, cls = "", id = "") => `<section class="p-sec ${cls}"${id ? ` id="${id}"` : ""}><div class="wrap"><h2>${esc(title)}</h2>${inner}</div></section>`;
const cards = (list) => `<div class="p-cards">${list.map(([href, t, d]) => `<a class="p-card" href="${href}"><h3>${esc(t)}</h3><p>${esc(d)}</p></a>`).join("")}</div>`;
const faqHtml = (faq) => `<div class="faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>`;
const closing = (form, text) => `<section class="p-close"><div class="wrap"><h2>${esc(text || "Tell us about the project")}</h2><p>Send the location, the scope and any plans or photos. We review it, visit the site, measure, and then give you a written proposal.</p>${cta(form)}</div></section>`;
const projCard = (p) => `<article class="p-proj" id="${p.slug}"><p class="tag">${esc(p.type)}</p><h3>${p.approved ? link(`/projects/${p.slug}/`, esc(p.name)) : esc(p.name)}</h3><p class="loc">${esc(p.location)}</p><p>${esc(p.summary)}</p><p class="p-links">${p.services.map((s) => link(`/services/${s}/`, esc(svc(s).name))).join(" · ")}</p></article>`;
const sentence = (t) => (t.match(/^.*?[.!?](?=\s|$)/) || [t])[0];

/* ---------- services ---------- */
for (const s of SERVICES) {
  const inAreas = areas.filter((a) => a.services.includes(s.slug));
  const pr = PROJECTS.filter((p) => p.services.includes(s.slug));
  page({
    path: `/services/${s.slug}/`, title: s.title, desc: s.desc, h1: s.h1, intro: s.intro, eyebrow: s.group, form: s.form, faq: s.faq,
    crumbs: [["Services", "/services/"]], crumb: s.name,
    ld: [{ "@type": "Service", "@id": `${SITE.url}/services/${s.slug}/#service`, name: s.name, serviceType: s.name, description: s.desc, url: `${SITE.url}/services/${s.slug}/`, provider: { "@id": ORG }, areaServed: (inAreas.length ? inAreas : areas).flatMap((a) => a.place.map((n) => ({ "@type": "City", name: n.includes(",") ? n : n + ", TX" }))) }],
    body: `<section class="p-sec light"><div class="wrap p-two"><div><h2>Overview</h2>${s.overview.map((t) => `<p>${inline(t)}</p>`).join("")}</div>${pic(photoFor(s), PHOTO[photoFor(s)], "(max-width:900px) 92vw, 540px", "p-photo")}</div></section>
${sec("What we take on", `<div class="p-check">${ul(s.scope)}</div>`)}
${sec("How the work is done", `<ol class="p-steps">${s.method.map(([t, d]) => `<li><h3>${esc(t)}</h3><p>${esc(d)}</p></li>`).join("")}</ol>`, "light")}
<section class="p-sec"><div class="wrap p-three"><div><h2>Materials</h2><p>${esc(s.materials)}</p></div><div><h2>Quality control</h2>${ul(s.quality)}</div><div><h2>Safety</h2><p>${esc(s.safety)}</p></div></div></section>
${pr.length ? sec("Related project experience", `<div class="p-projs">${pr.map(projCard).join("")}</div>`, "light") : ""}
${sec("Common questions", faqHtml(s.faq))}
${sec("Related services", cards(s.related.map((r) => { const x = svc(r); return [`/services/${r}/`, x.name, sentence(x.desc.replace(/^[^.]*\.\s*/, "")) || x.desc]; })), "light")}
<section class="p-sec"><div class="wrap p-two"><div><h2>Where we do this work</h2><p>${inAreas.length ? "Local conditions and permits for this service:" : "We are based in El Paso and take on projects across West Texas:"}</p><ul>${(inAreas.length ? inAreas : areas).map((a) => `<li>${link(`/service-areas/${a.slug}/`, esc(a.name))}</li>`).join("")}</ul></div><div><h2>${s.guides.length ? "Guides" : "More"}</h2><ul>${s.guides.length ? s.guides.map((g) => `<li>${link(`/guides/${g}/`, esc(guide(g).h1))}</li>`).join("") : `<li>${link("/projects/", "Project experience")}</li><li>${link("/services/", "All services")}</li>`}</ul></div></div></section>
${closing(s.form)}`,
  });
}
const groups = [["Commercial and industrial", "Buildings that work for a living: new, added to, remodeled or restored."], ["Infrastructure", "What goes in the ground first: earthwork, utilities and concrete."], ["Manufacturing", "Our shop: cabinets, millwork, CNC parts and metal."], ["Management", "Planning, pricing and control for the whole project."], ["Residential", "Additions and remodels for homeowners, run with the same planning."]];
const svcCards = (g) => cards(SERVICES.filter((s) => s.group === g).map((s) => [`/services/${s.slug}/`, s.name, sentence(s.intro).length > 150 ? s.desc : s.intro]));
page({
  path: "/services/", title: "Commercial & Industrial Construction Services, El Paso", desc: "WGC construction services: commercial and industrial building, remodeling, concrete, excavation, underground utilities, steel, roofing, fabrication and homes.",
  h1: "Construction services", intro: "Three divisions and one point of responsibility. Choose a service to see what we take on, how the work is done and what to ask before you hire anyone.", crumbs: [], crumb: "Services", pageType: "CollectionPage",
  ld: [{ "@type": "ItemList", itemListElement: SERVICES.map((s, i) => ({ "@type": "ListItem", position: i + 1, name: s.name, url: `${SITE.url}/services/${s.slug}/` })) }],
  body: groups.map(([g, d], i) => sec(g, `<p class="p-lead">${d}</p>${svcCards(g)}`, i % 2 ? "" : "light", g.toLowerCase().replace(/ /g, "-"))).join("\n") + closing(),
});

/* ---------- service areas ---------- */
for (const a of areas) page({
  path: `/service-areas/${a.slug}/`, title: a.title, desc: a.desc, h1: a.h1, intro: a.intro, eyebrow: "Service area", faq: a.faq,
  crumbs: [["Service areas", "/service-areas/"]], crumb: a.name,
  body: `<section class="p-sec light"><div class="wrap p-prose">${a.sections.map(([t, d]) => `<h2>${esc(t)}</h2><p>${esc(d)}</p>`).join("")}</div></section>
${sec("Services most requested here", cards(a.services.map((x) => [`/services/${x}/`, svc(x).name, sentence(svc(x).intro)])))}
${sec("Project experience", `<div class="p-projs">${a.projects.map((x) => projCard(project(x))).join("")}</div>`, "light")}
${sec("Local questions", faqHtml(a.faq))}
<section class="p-sec light"><div class="wrap"><h2>Local sources</h2><ul>${a.sources.map(([t, h]) => `<li><a href="${h}" rel="noopener">${esc(t)}</a></li>`).join("")}</ul></div></section>
${closing()}`,
});
page({
  path: "/service-areas/", title: "Service Areas: El Paso & West Texas", desc: "Where Western General Contracting works: El Paso, El Paso County, and Alpine, Marfa and Fort Davis, with the permit and site conditions of each area.",
  h1: "Where we work", intro: "We are based in El Paso and take on projects across West Texas. Codes, soils and logistics change with the address, so each area has its own page.", crumbs: [], crumb: "Service areas", pageType: "CollectionPage",
  body: sec("Our areas", cards(areas.map((a) => [`/service-areas/${a.slug}/`, a.name, a.intro])), "light") +
    sec("Elsewhere in West Texas", `<div class="p-prose"><p>Civil, commercial and historic projects can justify travel. Our experience includes sanitary sewer and excavation work in West Texas and a historic hotel renovation in Alpine. What decides it is the size of the work, the schedule and whether the local supply of concrete, equipment and trades fits the job.</p><p>If your site is not listed, send the location and scope. We will tell you quickly if we are a good fit, and say so if we are not.</p></div>`) + closing(),
});

/* ---------- projects ---------- */
for (const p of cases) {
  const s = p.study, img = s.photos[0];
  page({
    path: `/projects/${p.slug}/`, title: `${p.name}, ${p.location}`, desc: `${p.name} in ${p.location}. ${p.summary} ${sentence(s.result)}`.slice(0, 160), h1: p.name, intro: p.summary, eyebrow: `${p.type} · ${p.location}`, type: "article", image: "/" + img.src,
    crumbs: [["Projects", "/projects/"]], crumb: p.name,
    ld: [{ "@type": "Article", headline: p.name, description: p.summary, image: s.photos.map((f) => ({ "@type": "ImageObject", url: `${SITE.url}/${f.src}`, caption: f.caption || f.alt })), author: { "@id": ORG }, publisher: { "@id": ORG }, about: p.services.map((x) => ({ "@id": `${SITE.url}/services/${x}/#service` })), contentLocation: { "@type": "Place", name: p.location } }],
    body: `<section class="p-sec light"><div class="wrap p-prose"><h2>The challenge</h2><p>${inline(s.challenge)}</p><h2>How we built it</h2><ol>${s.approach.map((x) => `<li>${inline(x)}</li>`).join("")}</ol><h2>Engineering considerations</h2><p>${inline(s.engineering)}</p><h2>Materials and equipment</h2><p>${inline(s.materials)}</p><h2>Quality control</h2><p>${inline(s.quality)}</p><h2>Result</h2><p>${inline(s.result)}</p><p>Completed: ${esc(s.completed)}</p></div></section>
${sec("Photos", `<div class="p-gallery">${s.photos.map((f) => `<figure><img src="/${f.src}" alt="${esc(f.alt)}" loading="lazy" decoding="async"><figcaption>${esc([f.stage, f.caption].filter(Boolean).join(": "))}</figcaption></figure>`).join("")}</div>`)}
${sec("Related services", cards(p.services.map((x) => [`/services/${x}/`, svc(x).name, sentence(svc(x).intro)])), "light")}${closing(svc(p.services[0]).form, "Have a similar project?")}`,
  });
}
page({
  path: "/projects/", title: "Construction Projects in El Paso & West Texas", desc: "WGC project experience in El Paso, Alpine and West Texas: historic hotel renovation, sanitary sewer, home additions, metal roofing and custom fabrication.",
  h1: "Project experience", intro: "A sample of the project types we deliver across the region. Client names and addresses are left out unless the owner agrees to share them.", crumbs: [], crumb: "Projects", pageType: "CollectionPage",
  ld: Object.entries(PHOTO).map(([n, alt]) => ({ "@type": "ImageObject", contentUrl: `${SITE.url}/assets/${n}.jpg`, caption: alt, width: IMG[n][0], height: IMG[n][1], creator: { "@id": ORG } })),
  body: sec("Recent work", `<div class="p-projs">${PROJECTS.map(projCard).join("")}</div>`, "light") +
    sec("On site", `<div class="p-gallery">${Object.entries(PHOTO).map(([n, alt]) => `<figure>${pic(n, alt, "(max-width:900px) 92vw, 380px")}<figcaption>${esc(alt)}</figcaption></figure>`).join("")}</div>`) + closing(),
});

/* ---------- guides ---------- */
const block = ([t, a, b]) => t === "h" ? `<h2>${esc(a)}</h2>` : t === "p" ? `<p>${inline(a)}</p>` : t === "ul" ? ul(a) : t === "ol" ? ul(a).replace(/^<ul>|<\/ul>$/g, (m) => m.replace("ul", "ol"))
  : `<div class="p-table"><table><thead><tr>${a.map((c) => (c ? `<th scope="col">${esc(c)}</th>` : "<td></td>")).join("")}</tr></thead><tbody>${b.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join("")}</tr>`).join("")}</tbody></table></div>`;
const nice = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
for (const g of GUIDES) page({
  path: `/guides/${g.slug}/`, title: g.title, desc: g.desc, h1: g.h1, eyebrow: g.topic, type: "article", published: g.published, updated: g.updated, cta: false,
  crumbs: [["Guides", "/guides/"]], crumb: g.name,
  meta: `<p class="p-meta">By ${SITE.name} · <time datetime="${g.updated}">${g.updated === g.published ? "Published" : "Updated"} ${nice(g.updated)}</time></p>`,
  ld: [{ "@type": "Article", headline: g.h1, description: g.desc, datePublished: g.published, dateModified: g.updated, author: { "@id": ORG }, publisher: { "@id": ORG }, image: SITE.url + "/assets/img/og.jpg", mainEntityOfPage: { "@id": `${SITE.url}/guides/${g.slug}/#webpage` }, articleSection: g.topic, citation: g.sources.map(([, h]) => h) }],
  body: `<section class="p-sec light"><div class="wrap p-prose"><div class="p-answer"><p class="p-k">Short answer</p><p>${inline(g.answer)}</p></div>${g.body.map(block).join("\n")}<h2>Sources</h2><ul>${g.sources.map(([t, h]) => `<li><a href="${h}" rel="noopener">${esc(t)}</a></li>`).join("")}</ul></div></section>
${sec("Related services", cards(g.services.map((x) => [`/services/${x}/`, svc(x).name, sentence(svc(x).intro)])))}${closing(svc(g.services[0]).form)}`,
});
page({
  path: "/guides/", title: "Construction Guides for Texas Property Owners", desc: "Plain-language construction guides from an El Paso contractor: permits, historic tax credits, home additions, bids, trench safety and desert foundations.",
  h1: "Construction guides", intro: "Straight answers to the questions owners ask us before a project, with sources you can check.", crumbs: [], crumb: "Guides", pageType: "CollectionPage", cta: false,
  body: sec("All guides", cards(GUIDES.map((g) => [`/guides/${g.slug}/`, g.h1, g.desc])), "light") + closing(),
});

/* ---------- company pages ---------- */
page({
  path: "/about/", title: "About Western General Contracting, El Paso TX", desc: "Western General Contracting is an El Paso general contractor with construction, infrastructure and manufacturing divisions under one roof. How we work and why.",
  h1: "About Western General Contracting", intro: "A multidisciplinary construction company based in El Paso, Texas, focused on commercial and industrial construction. We also take on residential and specialty projects.", crumbs: [], crumb: "About", pageType: "AboutPage",
  body: `<section class="p-sec light"><div class="wrap p-two"><div><h2>Who we are</h2><p>WGC brings general contracting, construction management, structural work, historic restoration, infrastructure, architectural finishes and custom fabrication into one company. Our team has more than 50 years of combined experience.</p><p>There are three divisions. ${link("/services/#commercial-and-industrial", "Construction")} builds, adds to and restores commercial and industrial buildings. Infrastructure handles ${link("/services/excavation-site-work/", "excavation")}, ${link("/services/underground-utilities/", "underground utilities")} and ${link("/services/concrete-foundations/", "concrete")}. Manufacturing makes ${link("/services/custom-cabinetry/", "cabinetry")} and ${link("/services/cnc-fabrication/", "CNC and metal parts")}.</p></div>${pic("job-crew", PHOTO["job-crew"], "(max-width:900px) 92vw, 540px", "p-photo")}</div></section>
${sec("How we price", `<div class="p-prose"><p>We measure first and price second. The proposal covers everything the job really needs, so you can compare real numbers. We do not win work with a low figure and make it up in change orders.</p><p>Every change during a job gets a written change order with the price and time it adds, and nothing moves forward until you sign it. ${link("/guides/compare-contractor-bids/", "Our guide to comparing bids")} works on ours too.</p></div>`)}
${sec("What we hold ourselves to", ul(["Integrity and accountability", "Technical problem-solving", "Quality craftsmanship", "Safety and responsibility", "Clear communication", "Continuous improvement"]), "light")}
${sec("Mission", `<div class="p-prose"><p>To give every customer the best from the start: honest scope, quality work and clear communication, priced fairly so we can keep doing the job right.</p></div>`)}${closing()}`,
});
page({
  path: "/contact/", title: "Contact WGC: Proposals, Bids & Subcontractors", desc: "Contact Western General Contracting in El Paso, TX. Call (915) 494-5074, request a proposal, send a bid invitation or introduce your trade company.",
  h1: "Contact Western General Contracting", intro: "Call, write or send your project details. Tell us which one of these you are, and it reaches the right place faster.", crumbs: [], crumb: "Contact", pageType: "ContactPage",
  body: `<section class="p-sec light"><div class="wrap p-three"><div><h2>Owners</h2><p>Use the ${link("/#start", "proposal request form")}. It asks for the project type, location, budget, start date and scope, and takes about two minutes.</p><p>Phone: <a href="tel:${SITE.phone}">${SITE.phoneText}</a><br>Second line: <a href="tel:+19158220253">(915) 822-0253</a><br>Email: <a href="mailto:${SITE.email}">${SITE.email}</a></p></div>
<div id="bids"><h2>Bid invitations</h2><p>Architects, developers and public owners: send the bid date, location, scope, drawings and any pre-bid meeting.</p><p><a class="btn btn-dark" data-track="bid_invitation" href="mailto:${SITE.email}?subject=Bid%20invitation%3A%20&amp;body=Project%3A%0ALocation%3A%0ABid%20date%3A%0APre-bid%20meeting%3A%0AScope%20for%20WGC%3A%0ALink%20to%20drawings%3A">Send a bid invitation →</a></p></div>
<div id="subcontractors"><h2>Subcontractors and suppliers</h2><p>Introduce your company, trades, crew size, service area and insurance. We work with trade partners across West Texas.</p><p><a class="btn btn-dark" data-track="subcontractor_inquiry" href="mailto:${SITE.email}?subject=Subcontractor%20%2F%20supplier%20introduction&amp;body=Company%3A%0ATrades%3A%0ACrew%20size%3A%0AService%20area%3A%0AInsurance%3A%0AReferences%3A">Introduce your company →</a></p></div></div></section>
${sec("Where we are", `<div class="p-prose"><p>${SITE.street ? esc(`${SITE.street}, ${SITE.city}, ${SITE.region} ${SITE.zip || ""}`) : "Based in El Paso, Texas. We meet at your project site, by appointment."}</p><p>See ${link("/service-areas/", "the areas we serve")}.</p></div>`)}`,
});
page({
  path: "/privacy/", title: "Privacy", desc: "What Western General Contracting's website collects, what happens when you send a project request, and how to ask us to delete your information.",
  h1: "Privacy", intro: "What this website collects, in plain words.", crumbs: [], crumb: "Privacy", cta: false,
  body: `<section class="p-sec light"><div class="wrap p-prose"><h2>When you request a proposal</h2><p>The form gathers your contact details, the project address and what you tell us about the job. Today it opens a message in your own email app, and nothing is sent until you press Send. This website does not keep a copy. Photos and plans travel only if you attach them to that email.</p><h2>How we use it</h2><p>To answer you, visit the site, and prepare a proposal. We do not sell your information. We may share project details with suppliers or trade partners when that is needed to price your job.</p><h2>Measuring visits</h2><p>If website analytics are turned on, we use Google Analytics to count visits and see which pages lead to calls or requests. Names, addresses, phone numbers and form answers are never sent to it. Your browser's Do Not Track and Global Privacy Control settings are respected.</p><h2>Other services</h2><p>The site is hosted on GitHub Pages and loads its fonts from Google Fonts. Both receive your IP address, as any website host does. Your browser also stores your 3D graphics setting and, until you close the tab, the page you arrived on.</p><h2>Your choices</h2><p>To see, correct or delete what you have sent us, write to <a href="mailto:${SITE.email}">${SITE.email}</a>.</p></div></section>`,
});
page({
  path: "/404.html", file: "404.html", noindex: true, title: "Page not found", desc: "This page does not exist. Find our services, projects and contact details.", h1: "That page isn't here", intro: "It may have moved, or the address has a typo. These will get you back on track.",
  body: sec("Start here", cards([["/services/", "Services", "Everything we build, restore and fabricate."], ["/projects/", "Projects", "A sample of our work."], ["/guides/", "Guides", "Permits, tax credits, bids and more."], ["/contact/", "Contact", "Call or write to us."]]), "light"),
});

/* ---------- home page blocks ---------- */
const HOME = { path: "/", title: "General Contractor El Paso: Commercial & Industrial | WGC", desc: "General contractor in El Paso, TX for commercial and industrial construction: concrete, steel, roofing, underground utilities, remodels and custom fabrication." };
let home = readFileSync(P("index.html"), "utf8");
const fill = (name, html) => {
  const re = new RegExp(`(<!--seo:${name}-->)[\\s\\S]*?(<!--/seo:${name}-->)`);
  if (!re.test(home)) throw new Error(`index.html is missing the seo:${name} block`);
  home = home.replace(re, (_, a, b) => `${a}\n${html}\n${b}`);
};
const homeFaq = [...home.matchAll(/<details[^>]*><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p>/g)].map((m) => [m[1], m[2]].map((x) => x.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim()));
fill("head", `<link rel="preload" as="image" type="image/avif" href="/assets/img/hero-wide.avif" media="(min-width:641px)">\n<link rel="preload" as="image" type="image/avif" href="/assets/img/hero-tall.avif" media="(max-width:640px)">\n` + head({ ...HOME, title: HOME.title, graph: [org, website, { "@type": "WebPage", "@id": SITE.url + "/#webpage", url: SITE.url + "/", name: HOME.title, description: HOME.desc, inLanguage: "en-US", isPartOf: { "@id": SITE.url + "/#website" }, about: { "@id": ORG } }, faqLd(homeFaq)] }) + "\n" + fonts);
// home page: one overview that changes with the trade picked. Every trade is in the page, so it also reads fine without scripts.
const byGroup = [...new Set(SERVICES.map((s) => s.group))].map((g) => [g, SERVICES.filter((s) => s.group === g)]);
const first = SERVICES[0].slug;
fill("services", `<div class="trades" id="trades">
<div class="trades-head"><h3>Overview by trade</h3><p>Pick a trade to see what it covers and how we run it.</p></div>
<div class="trade-tabs" role="tablist" aria-label="Trades">${byGroup.map(([g, list]) => `<span class="trade-group" role="presentation">${esc(g)}</span>${list.map((s) => `<button type="button" role="tab" id="tab-${s.slug}" aria-controls="trade-${s.slug}" aria-selected="${s.slug === first}"${s.slug === first ? "" : ' tabindex="-1"'}>${esc(s.name)}</button>`).join("")}`).join("")}</div>
<div class="trade-panels">${SERVICES.map((s) => `<div class="trade-panel${s.slug === first ? " on" : ""}" role="tabpanel" id="trade-${s.slug}" aria-labelledby="tab-${s.slug}"><p class="trade-kind">${esc(s.group)}</p><h4>${esc(s.name)}</h4><p class="trade-intro">${inline(s.intro)}</p><div class="trade-cols"><div><h5>What it covers</h5><ul>${s.scope.slice(0, 6).map((t) => `<li>${inline(t)}</li>`).join("")}</ul></div><div><h5>How it runs</h5><ol>${s.method.map(([t]) => `<li>${esc(t)}</li>`).join("")}</ol></div></div><p class="trade-go"><button class="btn btn-primary" type="button" data-type="${s.form}">Request a proposal</button>${link(`/services/${s.slug}/`, `Read the full page<span class="vh"> on ${esc(s.name.toLowerCase())}</span> →`)}</p></div>`).join("")}</div>
</div>`);
fill("projects", `<p class="more-link">${link("/projects/", "See all project experience →")}${link("/service-areas/", "Where we work →")}${link("/guides/", "Construction guides →")}</p>`);
fill("footer", footer());
home = home.replace(/((?:src|href|data-src)="\/?)((?:styles|pages)\.css|(?:app|scenes|world|config|track|site3d\.min)\.js)\?v=\w+/g, (_, a, f) => `${a}${f}?v=${ver(f)}`);
writeFileSync(P("index.html"), home);
pages.unshift({ ...HOME, lastmod: stamp("/", home.replace(/\?v=\w+/g, "").replace(/<!--seo:footer-->[\s\S]*?<!--\/seo:footer-->/, "")) });

/* ---------- redirects ---------- */
for (const { from, to } of REDIRECTS) {
  const f = from.endsWith("/") ? from.slice(1) + "index.html" : from.slice(1);
  mkdirSync(dirname(P(f)), { recursive: true });
  writeFileSync(P(f), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${SITE.url}${to}"><meta http-equiv="refresh" content="0;url=${to}"></head><body><a href="${to}">This page has moved</a></body></html>\n`);
}

/* ---------- remove pages that no longer exist in the data ---------- */
const keep = new Set([...pages.map((p) => p.path), ...REDIRECTS.map((r) => r.from)]);
for (const dir of ["services", "service-areas", "projects", "guides"]) for (const d of readdirSync(P(dir), { withFileTypes: true }))
  if (d.isDirectory() && !keep.has(`/${dir}/${d.name}/`)) rmSync(P(dir, d.name), { recursive: true });

/* ---------- sitemap, robots, llms.txt ---------- */
writeFileSync(P("sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${SITE.url}${p.path}</loc><lastmod>${p.lastmod}</lastmod></url>`).join("\n")}
</urlset>
`);
writeFileSync(P("robots.txt"), `# Search engines and AI assistants are welcome to read and cite this site.
User-agent: *
Allow: /

Sitemap: ${SITE.url}/sitemap.xml
`);
const line = (base) => (x) => `- [${x.name}](${SITE.url}/${base}/${x.slug}/): ${x.desc}`;
writeFileSync(P("llms.txt"), `# ${SITE.name}

> ${SITE.description}

- Phone: ${SITE.phoneText}
- Email: ${SITE.email}
- Location: ${SITE.city}, Texas
- Request a proposal: ${SITE.url}/#start

## Services
${SERVICES.map(line("services")).join("\n")}

## Service areas
${areas.map(line("service-areas")).join("\n")}

## Guides
${GUIDES.map(line("guides")).join("\n")}

## Company
- [Projects](${SITE.url}/projects/)
- [About](${SITE.url}/about/)
- [Contact](${SITE.url}/contact/)
`);
writeFileSync(stampFile, JSON.stringify(nextStamps, null, 1) + "\n");
console.log(`Built ${pages.length} indexable pages. Held back: ${AREAS.length - areas.length} area draft(s), ${PROJECTS.length - cases.length} project(s) without an approved case study.`);

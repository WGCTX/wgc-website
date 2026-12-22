// Project portfolio. Every entry shows as a summary on /projects/.
// To give a project its own case-study page:
//   1. fill in every field under `study` with facts (nothing invented, no client address, price or contract),
//   2. set approved: true once the client is fine with it being public,
//   3. run: node _seo/build.mjs
// The page, its structured data, links and sitemap entry are then made automatically.
// The build refuses to publish a case study with missing fields.
//
// study: {
//   completed: "2026-05",              // year or year-month
//   challenge: "...", approach: ["step", "step", "step"], engineering: "...",
//   materials: "...", quality: "...", result: "...",
//   photos: [{ src: "assets/projects/name.jpg", alt: "what the photo shows", caption: "..." , stage: "before|during|after" }],
// }
export const PROJECTS = [
  { slug: "historic-hotel-alpine", name: "Historic hotel renovation", location: "Alpine, TX", type: "Hospitality · Historic",
    summary: "Historic hospitality renovation and infrastructure improvements.", services: ["hotel-renovation", "historic-restoration"], area: "alpine-marfa-fort-davis-tx", approved: false, study: null },
  { slug: "sanitary-sewer-west-texas", name: "Sanitary sewer and excavation", location: "West Texas", type: "Civil & infrastructure",
    summary: "Sanitary sewer infrastructure and excavation.", services: ["underground-utilities", "excavation-site-work"], area: null, approved: false, study: null },
  { slug: "parish-metal-roofing", name: "Parish metal roofing", location: "El Paso area", type: "Religious facilities",
    summary: "Commercial metal roofing maintenance.", services: ["roofing"], area: "el-paso-tx", approved: false, study: null },
  { slug: "fabrication-shop", name: "WGC fabrication shop", location: "El Paso area", type: "Manufacturing",
    summary: "CNC manufacturing and custom fabrication capabilities.", services: ["cnc-fabrication", "custom-cabinetry"], area: "el-paso-tx", approved: false, study: null },
  { slug: "residential-addition-el-paso", name: "Residential addition and renovation", location: "El Paso, TX", type: "Residential",
    summary: "Residential addition and extensive renovation.", services: ["home-additions", "residential-remodeling"], area: "el-paso-tx", approved: false, study: null },
  { slug: "residential-expansion-el-paso", name: "Residential expansion", location: "El Paso area", type: "Residential · Structural",
    summary: "Expansion, structural improvements and outdoor living.", services: ["home-additions", "structural-construction"], area: "el-paso-tx", approved: false, study: null },
];

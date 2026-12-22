// Business facts used on every page, in the structured data, llms.txt and the footer.
// Anything set to null is UNCONFIRMED and is left out of the site until the owner fills it in.
export const SITE = {
  url: "https://thewesterngeneral.com",
  name: "Western General Contracting",
  shortName: "WGC",
  legalName: null,          // e.g. "Western General Contracting LLC", exactly as registered
  description: "Western General Contracting is a multidisciplinary general contractor based in El Paso, Texas. It focuses on commercial and industrial construction, with civil and underground utility work, structural construction, custom fabrication and historic restoration, and also takes on residential projects.",
  phone: "+19154945074",
  phoneText: "(915) 494-5074",
  email: "westerncontractingtx@gmail.com",
  city: "El Paso", region: "TX", country: "US",
  street: null, zip: null,  // only if customers may visit or you want the address public
  hours: null,              // e.g. ["Mo-Fr 07:00-17:00"]
  founded: null,            // e.g. "2015"
  social: [],               // full URLs of official profiles (Google Business Profile, Facebook, Instagram, LinkedIn)
  credentials: [],          // e.g. { name: "City of El Paso contractor registration", id: "..." }. Verified only.
  // New Mexico requires its own contractor license (NMSA 60-13). Set the CID license number here to
  // allow the New Mexico pages in areas.mjs to publish.
  nmLicense: null,
  areasServed: ["El Paso", "El Paso County", "Alpine", "Marfa", "Fort Davis"],
  // Search engine ownership codes (the content="..." value only)
  googleVerify: null,
  bingVerify: null,
};

// Old addresses that should forward to a new page: { from: "/old/", to: "/new/" }
export const REDIRECTS = [];

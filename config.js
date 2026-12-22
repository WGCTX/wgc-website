/* Western General Contracting website: where "Start your project" sends requests.
 *
 * TODAY (BuildOne not online yet): leave intakeUrl empty. The visitor's request opens as a
 * ready-to-send email to WGC, and the visitor is told to attach their photos/plans to it.
 *
 * WHEN BUILDONE GOES ONLINE: set intakeUrl to BuildOne's intake address, e.g.
 *   "https://app.thewesterngeneral.com/api/intake"
 * The site then POSTs each request (multipart: a "request" JSON field + the files) straight
 * to BuildOne, where it lands as a new lead on the Dashboard map. Payload format: INTAKE.md.
 */
window.WGC_CONFIG = {
  intakeUrl: "",
  fallbackEmail: "westerncontractingtx@gmail.com",
  site: "thewesterngeneral.com",
  ga4: "", // Google Analytics 4 measurement ID ("G-..."). Empty = no tracking at all.
};

# WGC website → BuildOne intake

How "Start your project" on thewesterngeneral.com hands a request to BuildOne.

## Today (BuildOne not online)
`config.js` → `intakeUrl: ""`. On Send, the visitor's email app opens a filled-in email to
westerncontractingtx@gmail.com (subject `Project request WEB-YYMMDD-XXXX: <job>`), and the visitor
attaches their photos/plans to it. Nothing is stored by the website itself.

## When BuildOne goes online (the merger)
1. Add a public route in BuildOne, e.g. `POST /api/intake` (no login; rate-limited; honeypot already
   handled by the site; CORS allow `https://thewesterngeneral.com`).
2. Set `intakeUrl` in `config.js` to that address.
3. The site sends `multipart/form-data`:
   - `request` — the JSON below
   - `files` — zero or more files (photos, PDFs, CAD; ≤ 25 MB each, checked in the browser)
4. BuildOne should: create or match a `clients` row (by phone/email), create a `projects` row with
   `status: "lead"`, store the files as project files (local-first), log an event
   (`actor: "website"`), and show it on the Dashboard map as a **New** flag. `emergency: true` → red
   alert flag (red only for alerts).

## `request` JSON (`schema: "buildone.intake/v1"`)
```json
{
  "schema": "buildone.intake/v1",
  "requestId": "WEB-261217-K3QZ",
  "source": "website",
  "site": "thewesterngeneral.com",
  "submittedAt": "2026-12-17T20:15:00.000Z",
  "client": {
    "name": "Maria Lopez", "phone": "(915) 555-0123", "email": "maria@example.com",
    "company": null, "contactPref": "call", "address": "1234 Mesa St, El Paso, TX 79912"
  },
  "project": {
    "name": "Lopez – Residential construction",
    "jobType": "residential",
    "workType": "remodel",
    "buildingType": "residential",
    "propertyType": "residential",
    "scope": ["Kitchen remodel", "Structural modification"],
    "sizeSqft": 250,
    "description": "Residential construction: Kitchen remodel, Structural modification. About 250 sq ft. Open up the wall to the dining room.",
    "customerNotes": "Open up the wall to the dining room.",
    "address": { "street": "1234 Mesa St", "city": "El Paso", "state": "TX", "zip": "79912" },
    "addressLine": "1234 Mesa St, El Paso, TX 79912",
    "timeline": "1-3mo",
    "emergency": false,
    "budgetRange": "25-100k",
    "status": "lead"
  },
  "attachments": [{ "name": "kitchen.jpg", "size": 812345, "type": "image/jpeg" }],
  "meta": { "page": "https://thewesterngeneral.com/", "referrer": null, "utm": {},
    "firstTouch": { "landing": "/services/home-additions/", "referrer": "https://www.google.com/", "utm": {} } }
}
```

### Field mapping to BuildOne tables
| Website field | BuildOne |
|---|---|
| `client.name/phone/email/address` | `clients.name/phone/email/address` |
| `project.name` | `projects.name` |
| `project.addressLine` | `projects.address` (map flag via the Census geocoder, DECISIONS #65) |
| `project.workType` | `projects.work_type` (`new_construction` \| `remodel` \| `renovation` \| `restoration`; website service lines map: residential/structural/fabrication → `remodel`, commercial/industrial → `renovation`, historic → `restoration`, civil → `new_construction`; the original is kept in `jobType`) |
| `project.buildingType` | `projects.building_type` |
| `project.description` | `projects.description` |
| `project.status` | `projects.status = "lead"` |
| timeline, budget, scope, size, contact pref | no column yet: put in `projects.description` / `events` until fields exist |

Values: `jobType` commercial · industrial · residential · historic · civil · structural · fabrication. `propertyType` residential · commercial · multifamily · hospitality · industrial · religious · historic. `address.state` TX · NM.
`timeline` emergency · asap · 1-3mo · 3-6mo · planning. `budgetRange` under-25k · 25-100k · 100-500k · 500k-plus · unsure.

`meta.firstTouch` is the first page of the visit and where the visitor came from. Store it with the lead: a Google or Bing
referrer with no `utm` values is an organic search lead, which is how won jobs get tied back to search.

## What the server has to check (never trust the browser)
- Re-validate every field: required values, lengths, ZIP, email, and only the listed `jobType` / `timeline` / `budgetRange` values.
- Files: allow only PDF, JPG, PNG, WEBP, HEIC, DWG, DXF. Check the real file signature, not the name. Limit size and count.
  Store under a random name outside any public folder and never serve them without a login.
- Spam: rate-limit by IP, drop anything that fills `company_website`, and refuse other origins.

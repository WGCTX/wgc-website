# Western General Contracting website

Static site for thewesterngeneral.com, hosted on GitHub Pages. Pushing `main` publishes it.

## Adding or changing pages
Edit the data, never the generated HTML:

| To change | Edit |
|---|---|
| Phone, email, address, hours, licenses, social profiles, search verification codes | `_seo/site.mjs` |
| A service page | `_seo/services.mjs` |
| A service area | `_seo/areas.mjs` |
| A project (and its case study) | `_seo/projects.mjs` |
| A guide | `_seo/guides.mjs` |
| An old address that should forward | `REDIRECTS` in `_seo/site.mjs` |
| The home page | `index.html` (blocks between `<!--seo:...-->` marks are filled in for you) |

Then:

    node _seo/build.mjs     # makes the pages, titles, structured data, links, sitemap, llms.txt
    node _seo/check.mjs     # finds missing tags, broken links, copies, leaked drafts, unverified claims

New photos or 3D textures: `python _seo/images.py`.

One-time setup on a new computer: `git config core.hooksPath .githooks`. After that, a push is
rebuilt and checked first, and a failed check stops it. `check.mjs --links` tests outside links and
`check.mjs --live` tests the site that is online. GitHub runs all three every Monday.

## Rest of the site
- `styles.css` (shared), `pages.css` (inner pages), `app.js` (home and request form), `pages.js` (phone menu)
- `site3d.js`: the 3D building. The site loads `site3d.min.js`, which `build.mjs` makes from it
- `track.js`: conversion and speed tracking. Off until `ga4` is set in `config.js`
- `config.js`: where project requests go (email today, BuildOne later, see `INTAKE.md`)

Preview: `python -m http.server 5174` in this folder, then open http://127.0.0.1:5174

# Western General Contracting website

Static site for thewesterngeneral.com (El Paso, TX). Plain HTML/CSS/JS, no build step.

- `index.html`, `styles.css`, `app.js`: the page and its interactions
- `house3d.js`: the 3D "Watch your job go up" house (three.js in `vendor/`, MIT licence)
- `config.js`: where "Start your project" sends requests (email today, BuildOne later)
- `INTAKE.md`: the request format BuildOne will receive

Preview locally: `python -m http.server 5174` in this folder, then open http://127.0.0.1:5174

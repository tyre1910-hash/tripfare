# Tripfare: Road Trip Planner

Plan the drive, split the fare. A responsive, 4-page web app built with plain HTML, CSS and JavaScript. It has no build step, no framework and needs no API keys.

## Run it locally
Some browsers block `fetch()` from `file://` pages, so serve the folder:

```bash
cd Tripfare
python3 -m http.server 5180
```

Then open http://localhost:5180.

## Deploy to Netlify
**Option A: drag and drop (fastest)**
1. Go to https://app.netlify.com/drop
2. Drag the whole `Tripfare` folder onto the page.
3. Netlify gives you a live URL. Rename it under *Site configuration → Change site name*.

**Option B: from GitHub (auto-deploys on every push)**
1. Push this folder to a GitHub repo.
2. In Netlify: *Add new site → Import an existing project → GitHub*, and pick the repo.
3. Leave the build command empty and set the publish directory to `.` (already set in `netlify.toml`).

Your proposal files (`PROPOSAL.md`, `Tripfare-Proposal.pdf`, `proposal-print.html`) are in this folder but `_redirects` returns "not found" for them (and for `AUDIT.md`) on the live site, so your name isn't published.

## File structure
```
index.html        Home / landing page (includes the privacy notice)
plan.html         Trip planner (map, costs, overnight stops, weather)
split.html        Shared-expense splitter
trips.html        Saved trips: search, sort, compare, export/import
404.html          "Page not found" page
css/styles.css    All styles (light + dark themes)
js/theme-init.js  Applies the saved theme before first paint (no flash)
js/icons.js       Self-hosted subset of Lucide icons (generated, do not edit)
js/common.js      Storage, settings, units, formatting, nav, toasts, preferences dialog
js/api.js         fetch() wrappers for Photon, OSRM, Open-Meteo
js/plan.js        Planner page logic
js/split.js       Split page logic
js/trips.js       Trips page logic
_headers          Security headers (Content-Security-Policy etc.) for Netlify
_redirects        Blocks the proposal files and tools/ from being served publicly
tools/build-icons.js  Regenerates js/icons.js after you add a new icon
```

## Adding an icon
Use `<i data-lucide="icon-name"></i>` (names from https://lucide.dev), then rebuild the subset:
```bash
curl -sL -o /tmp/lucide.js https://unpkg.com/lucide@1.86.0/dist/umd/lucide.js
node tools/build-icons.js /tmp/lucide.js
```

## Credits
Map data © OpenStreetMap contributors · Routing: OSRM · Geocoding: Photon by komoot · Weather: Open-Meteo · Map library: Leaflet · Icons: Lucide

Note: OSRM's public demo server and Photon are free community services meant for light use. They are fine for a class project, but a production app would host its own or use a paid tier.

# Tripfare: Pre-launch Audit

**Date:** December 2, 2026 · **Scope:** all 5 pages (Home, Plan, Split, My trips, 404), light and dark themes, desktop and mobile

## How it was audited
| Area | Method |
|---|---|
| Accessibility | axe-core 4.10 (the engine behind Lighthouse's accessibility score), WCAG 2.1 AA + best-practice rules, run on every page in both themes with real data loaded |
| Security | Code review of every place user or API data enters the page; a malicious import file with script-injection payloads; Content-Security-Policy tested on a local server sending the real headers |
| Performance | Measured the size of every third-party file |
| Reliability | Reviewed what happens when an API, CDN or browser storage fails |
| Privacy and legal | Reviewed what data leaves the browser, what gets published, and the attributions the data providers require |

## Results
| | Before | After |
|---|---|---|
| Accessibility violations (axe, 10 page/theme combinations) | 4 types across 3 pages | **0** |
| Icon library downloaded on every page | 517 KB, unpinned `@latest` | **14.9 KB**, pinned to v1.86.0 |
| Security headers | basic | **Strict CSP** (no inline scripts or styles), Permissions-Policy, nosniff |
| Third-party script integrity | none | **SRI hashes** on Leaflet |
| Personal files published on deploy | proposal PDF with your name would be public | **blocked** (404) |

## Findings and fixes
| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | High | **Icon library: 517 KB on every page, loaded as `@latest`.** About 97% of it was unused, and any new release could change or break icons on the live site without warning. | Built a self-hosted subset of only the 69 icons used (`js/icons.js`, 14.9 KB) from a pinned version. `tools/build-icons.js` regenerates it. |
| 2 | High | **Proposal PDF (with your name) would be published** if the whole folder were uploaded to Netlify, along with build tools. | `_redirects` returns 404 for `PROPOSAL.md`, `Tripfare-Proposal.pdf`, `proposal-print.html`, `README.md`, `AUDIT.md` and `tools/`. |
| 3 | High | **No Content-Security-Policy.** Any injected script would run freely. | Strict CSP in `_headers` that allows only this site, unpkg (Leaflet), Google Fonts, OSM tiles and the 3 APIs. Tested: everything works, 0 violations, and inline styles aren't even needed. |
| 4 | Medium | **Leaflet loaded from a CDN with no integrity check.** A compromised CDN could serve malicious code. | Added SHA-256 Subresource Integrity hashes (they match Leaflet's official ones). |
| 5 | Medium | **Planner crashes if the map library fails to load** (CDN outage, content blocker). | The map is now optional: costs, stops and weather still work and a notice replaces the map. *Verified by code review only; not simulated in a browser.* |
| 6 | Medium | **Exported trip backups could not be restored**, so trips were lost when browser data was cleared. | Added Import on My trips. The file is treated as untrusted: every field is type-checked and rebuilt, IDs are validated, and existing trips are never overwritten. Tested with a file containing script-injection payloads: all neutralized. |
| 7 | Medium | **Saving could crash silently** when browser storage is full or blocked (some private-browsing modes). | `Store.set` catches the error and tells the user. |
| 8 | Medium | **Light-mode contrast below WCAG AA:** small orange labels (4.36:1), the white text on the orange total card (4.48:1) and the yellow "Plan for delays" badge. | Added darker text tokens (`--accent-text`, `--gold-text`) and removed the opacity on the total card. All now pass 4.5:1. |
| 9 | Low | **Heading order skipped a level** on My trips (h1 → h3), which breaks screen-reader navigation and the course's heading rule. | Added a visually hidden "Saved trips" h2. |
| 10 | Low | **No privacy notice**, even though searched places are sent to third-party services. | Added a Privacy section on Home and a footer link on every page. |
| 11 | Low | **Costs looked like guarantees.** | Added "Estimates only…" under the cost breakdown. |
| 12 | Low | **No custom 404 page**, so a broken link showed Netlify's generic error. | Added a branded `404.html`. |
| 13 | Low | Defense in depth: trip IDs were put into HTML unescaped. They were safe only because the app generates them itself. | Escaped them (this matters now that import exists). |
| 14 | Low | "~0 fill-ups on the way" read awkwardly. | Now reads "No fill-ups needed". |
| 15 | Low | No link-preview metadata for when the URL is shared. | Added Open Graph title/description and `theme-color` on every page. |

## Known limitations (accepted for a class project)
- **OSRM, Photon and OpenStreetMap tiles are free community services** with fair-use limits and no uptime guarantee. A real business would self-host them or pay for a provider (Mapbox, Google, Stadia).
- **Data lives in one browser.** There's no sync between devices. Export/Import is the workaround.
- **Currency is always USD**, even when metric units are selected.
- **Gas price is entered by hand.** There is no free, keyless, nationwide gas-price API.

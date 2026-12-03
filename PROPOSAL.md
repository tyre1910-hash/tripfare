# Tripfare: Project Proposal (Session 1)

**Quentin Jenkins** · December 2, 2026

**Project type:** Road Trip Planner (from the instructor's list), expanded with route mapping, overnight-stop planning and a group expense splitter.

## The idea
Tripfare is a road-trip planner for college students and friend groups. Map apps tell you how to get somewhere. Tripfare answers the questions people actually argue about before and after a road trip:

1. **What will this trip really cost?** That includes fuel, lodging, food and tolls, not just gas.
2. **Where should we stop each night?**
3. **Is the weather going to be a problem?**
4. **Who owes whom when it's over?**

## Intended users
- Students planning spring-break or holiday drives with friends
- Anyone comparing two trip options (e.g. beach vs. mountains, SUV vs. hybrid)

## Pages (4)
| Page | Purpose | Key features |
|---|---|---|
| **Home** (`index.html`) | Explain the app, guide new users | Hero, feature cards, how-it-works steps, data credits |
| **Plan a trip** (`plan.html`) | Core tool | Place autocomplete, up to 3 stops, interactive route map, cost calculator, overnight stops, itinerary, weather along the route, save trip |
| **Split costs** (`split.html`) | Shared-expense calculator | Travelers, expenses by category, balances chart, "fewest payments" settle-up, import costs from a saved trip, copy summary |
| **My trips** (`trips.html`) | Saved data | Search, sort, compare 2–3 trips side by side (best value highlighted), open/split/delete, export JSON |

## Free APIs and libraries (no keys, no sign-up)
| Service | Used for |
|---|---|
| **Photon** (komoot) | Place search, autocomplete, reverse geocoding |
| **OSRM** | Driving route, distance, drive time |
| **Open-Meteo** | 16-day daily forecast at each stop |
| **Leaflet + OpenStreetMap/CARTO tiles** | Interactive map |
| **Lucide** | Icon set |
| **Google Fonts** | Inter + Space Grotesk |

## Meaningful data processing
- Fuel cost = distance ÷ fuel economy × gas price, with metric/imperial conversion
- Driving days from max hours per day; lodging nights and food days derived from that, plus round trip and nights at the destination
- Overnight stops placed evenly along the actual route geometry (haversine distance)
- Fill-up estimate from tank range (refuel at 20% left), CO₂ estimate
- Settle-up algorithm in whole cents (greedy matching of largest debtor to largest creditor)

## Saved user preferences (localStorage)
Units (miles/km), theme (light/dark/system), default fuel economy, gas price, driving hours per day, saved trips, split state and sort order.

## Course standards followed
- Semantic HTML (`header`, `nav`, `main`, `section`, `article`, `footer`), one `<main>` per page, headings in order
- External stylesheet only, no inline `style=` attributes; class selectors for styling (no ID selectors)
- `box-sizing: border-box`, Flexbox + Grid, responsive down to 360px
- HTML / CSS / JS kept in separate files; JS uses `fetch()` for APIs and updates the DOM
- Accessibility: skip link, labels on every input, keyboard-navigable autocomplete (ARIA combobox), `aria-live` regions, visible focus, reduced-motion support, color contrast in both themes

## Questions for the instructor
1. Are 4 pages the right scope, or should I add one (e.g. an "About / How costs are calculated" page)?
2. Would you like a specific extra feature, such as EV charging-cost mode, a packing checklist, or gas-price presets by state?
3. Is localStorage acceptable for "saved data", given there's no login?

## Instructor suggestions (fill in after Session 1)
- [ ] Suggestion 1:
- [ ] Suggestion 2:

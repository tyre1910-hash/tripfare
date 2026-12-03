/* ==========================================================================
   Tripfare — Trip planner page
   Flow: read form -> geocode places -> OSRM route -> cost math -> render
         -> (async) name overnight stops + fetch weather -> save trip
   ========================================================================== */
'use strict';

const VEHICLES = {               // canonical US units: [mpg, tank gallons]
  hybrid: [50, 11.5],
  compact: [34, 12.5],
  sedan: [30, 15],
  suv: [26, 16],
  minivan: [22, 19],
  pickup: [20, 24],
};

const EXAMPLE = {
  from: { label: 'Chicago, Illinois, United States', lat: 41.8781, lon: -87.6298 },
  to: { label: 'Nashville, Tennessee, United States', lat: 36.1627, lon: -86.7816 },
  stops: [],
  travelers: 3, roundTrip: true, stay: 2, vehicle: 'sedan', lodging: 140, food: 40, extras: 25,
};

const form = $('#trip-form');
const F = {
  from: $('#from'), to: $('#to'), date: $('#date'), travelers: $('#travelers'), roundTrip: $('#roundtrip'),
  vehicle: $('#vehicle'), eff: $('#eff'), price: $('#price'), tank: $('#tank'),
  hpd: $('#hpd'), stay: $('#stay'), lodging: $('#lodging'), food: $('#food'), extras: $('#extras'),
};
const stopsBox = $('.stops');
const addStopBtn = $('.add-stop');
const resultsEl = $('.results');
const mapLoading = $('.map-loading');
const MAX_STOPS = 3;

let units = getSettings().units;   // units the form fields are currently shown in
let current = null;                // { id, inputs, result, route, overnight }
let stopCounter = 0;

/* ---------------------------------------------------------------- Map */
// If the map library fails to load (CDN outage, blocker), the planner still works without the map.
const hasMap = typeof window.L !== 'undefined';
let map = null;
let routeLayer = null;
if (hasMap) {
  map = L.map('map', { scrollWheelZoom: false }).setView([39.5, -98.35], 4);
  // OpenStreetMap standard tiles (free, no key). Dark mode is a CSS filter on the tile layer.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  map.on('click', () => map.scrollWheelZoom.enable());       // opt-in scroll zoom so the page still scrolls
  routeLayer = L.layerGroup().addTo(map);
} else {
  $('#map').innerHTML = '<div class="notice map-fallback"><i data-lucide="map"></i><span>The map could not load, but trip costs, stops and weather still work.</span></div>';
}

const pinIcon = (text, kind = '') => L.divIcon({
  className: '', html: `<div class="pin ${kind}"><b>${esc(text)}</b></div>`,
  iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28],
});

/* -------------------------------------------------------- Autocomplete */
function attachAutocomplete(input) {
  const list = input.parentElement.querySelector('.ac-list');
  let items = [];
  let active = -1;
  let timer;
  let controller;

  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', list.id);

  const close = () => {
    list.hidden = true; items = []; active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const render = () => {
    list.innerHTML = items.map((it, i) => `
      <li role="option" id="${list.id}-${i}" aria-selected="${i === active}" data-i="${i}">
        <span>${esc(it.name)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}
      </li>`).join('');
    list.hidden = !items.length;
    input.setAttribute('aria-expanded', String(!!items.length));
    if (active >= 0) input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
  };
  const choose = (i) => {
    const it = items[i];
    if (!it) return;
    setPlace(input, it);
    close();
  };

  input.addEventListener('input', () => {
    delete input.dataset.lat;
    delete input.dataset.lon;
    clearError(input);
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 3) { close(); return; }
    timer = setTimeout(async () => {
      controller?.abort();
      controller = new AbortController();
      try {
        items = await Api.geocode(q, 5, controller.signal);
        active = -1;
        render();
      } catch (err) {
        if (err.name !== 'AbortError') close();
      }
    }, 300);   // debounce: wait until the user pauses typing
  });

  input.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % items.length; render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + items.length) % items.length; render(); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { close(); }
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (li) { e.preventDefault(); choose(+li.dataset.i); }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
}

function setPlace(input, place) {
  input.value = place.label;
  input.dataset.lat = place.lat;
  input.dataset.lon = place.lon;
  clearError(input);
}
const readPlace = (input) => ({
  label: input.value.trim(),
  lat: input.dataset.lat ? +input.dataset.lat : null,
  lon: input.dataset.lon ? +input.dataset.lon : null,
});

/* --------------------------------------------------------------- Stops */
function addStop(place) {
  if ($$('.stop-field', stopsBox).length >= MAX_STOPS) return;
  stopCounter += 1;
  const id = `stop-${stopCounter}`;
  const field = document.createElement('div');
  field.className = 'field stop-field';
  field.innerHTML = `
    <label for="${id}">Stop along the way</label>
    <div class="ac-row">
      <div class="ac">
        <input id="${id}" class="place-input" type="text" autocomplete="off" placeholder="City or address" required>
        <ul class="ac-list" id="${id}-list" role="listbox" aria-label="Suggestions" hidden></ul>
      </div>
      <button type="button" class="icon-btn danger" aria-label="Remove this stop"><i data-lucide="x"></i></button>
    </div>`;
  stopsBox.append(field);
  const input = $('input', field);
  attachAutocomplete(input);
  if (place) setPlace(input, place);
  $('button', field).addEventListener('click', () => { field.remove(); updateStopButton(); });
  updateStopButton();
  icons();
  if (!place) input.focus();
}
function updateStopButton() {
  addStopBtn.hidden = $$('.stop-field', stopsBox).length >= MAX_STOPS;
}

/* ------------------------------------------------------ Units & presets */
function applyUnitLabels() {
  $('[data-u="eff"]', form).textContent = Units.effLabel(units);
  $('[data-u="price"]', form).textContent = Units.priceLabel(units);
  $('[data-u="vol"]', form).textContent = Units.volLabel(units);
}
function setVehicleFields(mpg, tank) {
  F.eff.value = round(Units.effOut(mpg, units), 1);
  F.tank.value = round(Units.volOut(tank, units), 1);
}
F.vehicle.addEventListener('change', () => {
  const v = VEHICLES[F.vehicle.value];
  if (v) setVehicleFields(v[0], v[1]);
});
[F.eff, F.tank].forEach((el) => el.addEventListener('input', () => { F.vehicle.value = 'custom'; }));

function fillDefaults() {
  const s = getSettings();
  units = s.units;
  applyUnitLabels();
  const preset = Object.entries(VEHICLES).find(([, v]) => Math.abs(v[0] - s.mpg) < 0.5);
  F.vehicle.value = preset ? preset[0] : 'custom';
  setVehicleFields(s.mpg, preset ? preset[1][1] : 15);
  F.price.value = round(Units.priceOut(s.gasPrice, units), 2);
  F.hpd.value = s.hoursPerDay;
  F.date.min = isoDate(new Date());
}

// When the user switches miles <-> km in Preferences, convert the numbers already typed
document.addEventListener('settings:change', (e) => {
  const next = e.detail.next.units;
  if (next === units) return;
  const mpg = Units.effIn(+F.eff.value, units);
  const price = Units.priceIn(+F.price.value, units);
  const tank = Units.volIn(+F.tank.value, units);
  units = next;
  applyUnitLabels();
  if (mpg) F.eff.value = round(Units.effOut(mpg, units), 1);
  if (price) F.price.value = round(Units.priceOut(price, units), 2);
  if (tank) F.tank.value = round(Units.volOut(tank, units), 1);
  if (current) { renderResults(); loadExtras(); }
});

/* ---------------------------------------------------------- Validation */
function setError(input, msg) {
  input.setAttribute('aria-invalid', 'true');
  const field = input.closest('.field');
  let err = $('.error', field);
  if (!err) {
    err = document.createElement('p');
    err.className = 'error';
    err.id = `${input.id}-error`;
    field.append(err);
  }
  err.textContent = msg;
  input.setAttribute('aria-describedby', err.id);
}
function clearError(input) {
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
  const field = input.closest('.field');
  if (field) $('.error', field)?.remove();
}

function readInputs() {
  let firstBad = null;
  const bad = (el, msg) => { setError(el, msg); firstBad = firstBad || el; };
  $$('input', form).forEach(clearError);

  const placeInputs = [F.from, ...$$('.stop-field input', stopsBox), F.to];
  placeInputs.forEach((el) => { if (!el.value.trim()) bad(el, 'Enter a city or address.'); });

  const numeric = [
    [F.travelers, 1, 12, 'Between 1 and 12 travelers.'],
    [F.eff, 1, 500, 'Enter your fuel economy.'],
    [F.price, 0.01, 100, 'Enter the gas price.'],
    [F.tank, 1, 500, 'Enter the tank size.'],
    [F.hpd, 2, 16, 'Between 2 and 16 hours.'],
    [F.stay, 0, 60, 'Between 0 and 60 nights.'],
    [F.lodging, 0, 5000, 'Enter 0 or more.'],
    [F.food, 0, 1000, 'Enter 0 or more.'],
    [F.extras, 0, 100000, 'Enter 0 or more.'],
  ];
  numeric.forEach(([el, min, max, msg]) => {
    const v = parseFloat(el.value);
    if (Number.isNaN(v) || v < min || v > max) bad(el, msg);
  });

  if (firstBad) { firstBad.focus(); return null; }
  return {
    from: readPlace(F.from),
    to: readPlace(F.to),
    stops: $$('.stop-field input', stopsBox).map(readPlace),
    date: F.date.value || null,
    travelers: Math.round(+F.travelers.value),
    roundTrip: F.roundTrip.checked,
    vehicle: F.vehicle.value,
    mpg: Units.effIn(+F.eff.value, units),
    price: Units.priceIn(+F.price.value, units),
    tank: Units.volIn(+F.tank.value, units),
    hpd: +F.hpd.value,
    stay: Math.round(+F.stay.value),
    lodging: +F.lodging.value,
    food: +F.food.value,
    extras: +F.extras.value,
  };
}

/* ------------------------------------------------------------- Helpers */
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDate(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const shortName = (label) => label.split(',')[0];

function haversine([lon1, lat1], [lon2, lat2]) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Point that lies `fraction` (0..1) of the way along a GeoJSON line */
function pointAlong(coords, fraction) {
  const segs = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversine(coords[i - 1], coords[i]);
    segs.push(d);
    total += d;
  }
  let target = total * fraction;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i]) {
      const t = segs[i] ? target / segs[i] : 0;
      const [lon1, lat1] = coords[i];
      const [lon2, lat2] = coords[i + 1];
      return { lat: lat1 + (lat2 - lat1) * t, lon: lon1 + (lon2 - lon1) * t };
    }
    target -= segs[i];
  }
  const [lon, lat] = coords[coords.length - 1];
  return { lat, lon };
}

/* ---------------------------------------------------------- Cost model */
function computeCosts(inp, route) {
  const oneWayMiles = route.distance / 1609.344;
  const oneWaySec = route.duration;
  const legsMult = inp.roundTrip ? 2 : 1;

  const miles = oneWayMiles * legsMult;
  const seconds = oneWaySec * legsMult;
  // Days of driving each way (5% tolerance so 8h05m at 8h/day stays one day)
  const daysOneWay = Math.max(1, Math.ceil(oneWaySec / (inp.hpd * 3600) - 0.05));
  const drivingDays = daysOneWay * legsMult;
  const roadNights = (daysOneWay - 1) * legsMult;
  const lodgingNights = roadNights + inp.stay;
  const tripDays = drivingDays + inp.stay;

  const gallons = miles / inp.mpg;
  const fuel = gallons * inp.price;
  const lodging = lodgingNights * inp.lodging;
  const food = tripDays * inp.travelers * inp.food;
  const extras = inp.extras;
  const total = fuel + lodging + food + extras;

  const rangeMiles = inp.tank * inp.mpg * 0.8;   // refuel with ~20% left in the tank
  const fuelStops = Math.max(0, Math.ceil(miles / rangeMiles) - 1);

  return {
    oneWayMiles, oneWaySec, miles, seconds, daysOneWay, drivingDays, roadNights,
    lodgingNights, tripDays, gallons, fuel, lodging, food, extras, total,
    perPerson: total / inp.travelers, fuelStops, co2kg: gallons * 8.887,
  };
}

/* ------------------------------------------------------------ Planning */
async function resolvePlaces(places, inputs) {
  for (let i = 0; i < places.length; i++) {
    if (places[i].lat != null) continue;
    const [hit] = await Api.geocode(places[i].label, 1);
    if (!hit) {
      setError(inputs[i], `We couldn't find "${places[i].label}". Try a nearby city.`);
      inputs[i].focus();
      throw new Error(`We couldn't find "${places[i].label}".`);
    }
    setPlace(inputs[i], hit);
    places[i] = { label: hit.label, lat: hit.lat, lon: hit.lon };
  }
  return places;
}

function setLoading(on, text = 'Finding the best route…') {
  mapLoading.hidden = !on;
  $('.loading-text', mapLoading).textContent = text;
  $('button[type="submit"]', form).disabled = on;
  resultsEl.setAttribute('aria-busy', on ? 'true' : 'false');
  resultsEl.classList.toggle('is-loading', on);
  // First plan: swap the "will appear here" placeholder for a skeleton of the results.
  if (on && resultsEl.querySelector(':scope > .empty')) {
    resultsEl.innerHTML = `<div class="skeleton" aria-hidden="true">
      <div class="sk-stats"><span></span><span></span><span></span><span></span></div>
      <div class="sk-block"></div><div class="sk-block short"></div></div>`;
  }
}

async function plan(existingId = null) {
  const inp = readInputs();
  if (!inp) return;
  setLoading(true);
  try {
    const placeInputs = [F.from, ...$$('.stop-field input', stopsBox), F.to];
    const places = await resolvePlaces([inp.from, ...inp.stops, inp.to], placeInputs);
    inp.from = places[0];
    inp.to = places[places.length - 1];
    inp.stops = places.slice(1, -1);

    setLoading(true, 'Calculating costs…');
    const route = await Api.route(places);
    const result = computeCosts(inp, route);

    // Evenly spaced overnight stops on the outbound drive
    const overnight = [];
    for (let k = 1; k < result.daysOneWay; k++) {
      const frac = k / result.daysOneWay;
      overnight.push({ ...pointAlong(route.geometry.coordinates, frac), night: k, atSec: result.oneWaySec * frac, name: null });
    }

    const keepName = current && current.id === existingId ? current.name : null;
    current = { id: existingId, name: keepName, inputs: inp, result, route, overnight, weather: null };
    drawRoute();
    renderResults();
    loadExtras();
    resultsEl.querySelector('.stats')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (err) {
    resultsEl.innerHTML = `<div class="notice error-box" role="alert"><i data-lucide="circle-alert"></i><div><strong>Couldn't plan this trip.</strong><br>${esc(err.message)}</div></div>`;
    icons();
  } finally {
    setLoading(false);
  }
}

function drawRoute() {
  const { inputs, route, overnight } = current;
  if (!hasMap) return;
  routeLayer.clearLayers();
  const latlngs = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  L.polyline(latlngs, { color: '#ffffff', weight: 9, opacity: 0.9 }).addTo(routeLayer);
  L.polyline(latlngs, { color: '#c2410c', weight: 5 }).addTo(routeLayer);

  L.marker([inputs.from.lat, inputs.from.lon], { icon: pinIcon('A'), title: 'Start' })
    .bindPopup(`<strong>Start</strong><br>${esc(inputs.from.label)}`).addTo(routeLayer);
  inputs.stops.forEach((s, i) => L.marker([s.lat, s.lon], { icon: pinIcon(i + 1, 'stop'), title: 'Stop' })
    .bindPopup(`<strong>Stop ${i + 1}</strong><br>${esc(s.label)}`).addTo(routeLayer));
  overnight.forEach((n) => L.marker([n.lat, n.lon], { icon: pinIcon('☾', 'night'), title: `Night ${n.night}` })
    .bindPopup(`<strong>Night ${n.night}</strong><br>Suggested overnight stop`).addTo(routeLayer));
  L.marker([inputs.to.lat, inputs.to.lon], { icon: pinIcon('B'), title: 'Destination' })
    .bindPopup(`<strong>Destination</strong><br>${esc(inputs.to.label)}`).addTo(routeLayer);

  map.invalidateSize();
  map.fitBounds(L.latLngBounds(latlngs), { padding: [36, 36] });
}

/* ----------------------------------------------------------- Rendering */
function itineraryItems() {
  const { inputs, route, overnight, result } = current;
  const items = [{ kind: 'start', sec: 0, place: shortName(inputs.from.label), note: 'Depart' }];
  let acc = 0;
  route.legs.slice(0, -1).forEach((leg, i) => {
    acc += leg.duration;
    items.push({ kind: 'waypoint', sec: acc, place: shortName(inputs.stops[i].label), note: 'Planned stop' });
  });
  overnight.forEach((n) => items.push({ kind: 'night', sec: n.atSec, place: n.name || 'Finding a town…', note: 'Overnight stop' }));
  items.push({ kind: 'end', sec: result.oneWaySec, place: shortName(inputs.to.label), note: 'Arrive' });
  items.sort((a, b) => a.sec - b.sec);

  const dayLen = result.oneWaySec / result.daysOneWay;
  return items.map((it) => {
    const day = Math.min(result.daysOneWay, Math.floor(it.sec / dayLen - 1e-6) + 1) || 1;
    const dateTxt = inputs.date ? ` · ${fmtDate(addDays(inputs.date, day - 1))}` : '';
    const drive = it.sec ? `Day ${day} · ${duration(it.sec - (day - 1) * dayLen)} of driving` : `Day 1${dateTxt}`;
    return { ...it, meta: it.sec ? `${drive}${dateTxt}` : drive };
  });
}

function renderResults() {
  const { inputs, result: r } = current;
  const parts = [
    ['fuel', 'Fuel', r.fuel, `${Units.vol(r.gallons)} at ${money(Units.priceOut(inputs.price, units))}/${Units.volLabel(units) === 'gal' ? 'gal' : 'L'}`],
    ['lodging', 'Lodging', r.lodging, `${r.lodgingNights} night${r.lodgingNights === 1 ? '' : 's'}`],
    ['food', 'Food', r.food, `${r.tripDays} day${r.tripDays === 1 ? '' : 's'} × ${inputs.travelers} people`],
    ['extras', 'Tolls & extras', r.extras, 'Flat amount'],
  ];
  const tripName = `${shortName(inputs.from.label)} → ${shortName(inputs.to.label)}`;

  resultsEl.innerHTML = `
    <div class="stats">
      <div class="stat hero-stat">
        <div class="k"><i data-lucide="wallet"></i> Total trip cost</div>
        <div class="v">${money(r.total, 0)}</div>
        <div class="s">${money(r.perPerson)} per person</div>
      </div>
      <div class="stat">
        <div class="k"><i data-lucide="route"></i> Distance</div>
        <div class="v">${Units.dist(r.miles)}</div>
        <div class="s">${inputs.roundTrip ? 'Round trip' : 'One way'}</div>
      </div>
      <div class="stat">
        <div class="k"><i data-lucide="clock"></i> Drive time</div>
        <div class="v">${duration(r.seconds)}</div>
        <div class="s">${r.drivingDays} driving day${r.drivingDays === 1 ? '' : 's'}</div>
      </div>
      <div class="stat">
        <div class="k"><i data-lucide="fuel"></i> Fuel</div>
        <div class="v">${money(r.fuel, 0)}</div>
        <div class="s">${r.fuelStops ? `~${r.fuelStops} fill-up${r.fuelStops === 1 ? '' : 's'} on the way` : 'No fill-ups needed'}</div>
      </div>
    </div>

    <article class="card">
      <div class="card-head">
        <h2>Where the money goes</h2>
        <span class="badge good"><i data-lucide="leaf"></i> ${num(r.co2kg, 0)} kg CO₂</span>
      </div>
      <div class="breakdown-bar" role="img" aria-label="Cost breakdown: ${parts.map(([, l, v]) => `${l} ${money(v, 0)}`).join(', ')}">
        ${parts.map(([k]) => `<span class="c-${k}" data-part="${k}"></span>`).join('')}
      </div>
      <ul class="legend">
        ${parts.map(([k, l, v, note]) => `<li><i class="c-${k}"></i><div>${l}<small>${esc(note)}</small></div><b>${money(v, 0)}</b></li>`).join('')}
      </ul>
      <p class="hint disclaimer">Estimates only. Real costs vary with traffic, detours, prices and driving style.</p>
    </article>

    <article class="card">
      <div class="card-head">
        <h2>Outbound itinerary</h2>
        <span class="badge">${r.daysOneWay} day${r.daysOneWay === 1 ? '' : 's'} · max ${inputs.hpd} h/day</span>
      </div>
      <ol class="timeline itinerary"></ol>
      ${inputs.roundTrip ? '<p class="hint">The drive home follows the same route in reverse.</p>' : ''}
    </article>

    <article class="card">
      <div class="card-head">
        <h2>Weather along the way</h2>
        <span class="badge"><i data-lucide="cloud-sun"></i> Open-Meteo</span>
      </div>
      <div class="weather-box"></div>
    </article>

    <article class="card no-print">
      <div class="card-head"><h2>Save this trip</h2></div>
      <form class="save-row save-form">
        <div class="field">
          <label for="trip-name">Trip name</label>
          <input id="trip-name" type="text" maxlength="60" value="${esc(current.name || tripName)}">
        </div>
        <button class="btn btn-primary" type="submit"><i data-lucide="save"></i> ${current.id ? 'Update trip' : 'Save trip'}</button>
        <button class="btn print-btn" type="button"><i data-lucide="printer"></i> Print</button>
      </form>
      <div class="after-save" ${current.id ? '' : 'hidden'}>
        <a class="btn btn-sm split-link" href="split.html?trip=${encodeURIComponent(current.id || '')}"><i data-lucide="hand-coins"></i> Split these costs</a>
        <a class="btn btn-sm" href="trips.html"><i data-lucide="bookmark"></i> View my trips</a>
      </div>
    </article>`;

  // Breakdown bar widths are data, so JS sets them after render
  parts.forEach(([k, , v]) => {
    const seg = $(`[data-part="${k}"]`, resultsEl);
    seg.style.width = r.total ? `${(v / r.total) * 100}%` : '0';
  });

  renderItinerary();
  renderWeather();
  $('.save-form', resultsEl).addEventListener('submit', saveTrip);
  $('.print-btn', resultsEl).addEventListener('click', () => window.print());
  icons();
}

function renderItinerary() {
  const ol = $('.itinerary', resultsEl);
  if (!ol) return;
  ol.innerHTML = itineraryItems().map((it) => `
    <li class="${it.kind === 'night' ? 'night' : it.kind === 'waypoint' ? 'waypoint' : ''}">
      <div class="place">${esc(it.place)}</div>
      <div class="t">${esc(it.note)} · ${esc(it.meta)}</div>
    </li>`).join('');
}

function weatherPoints() {
  const { inputs, overnight, result } = current;
  return [
    { label: shortName(inputs.from.label), lat: inputs.from.lat, lon: inputs.from.lon, day: 0, note: 'Departure' },
    ...overnight.map((n) => ({ label: n.name || `Night ${n.night}`, lat: n.lat, lon: n.lon, day: n.night - 1, note: `Night ${n.night}` })),
    { label: shortName(inputs.to.label), lat: inputs.to.lat, lon: inputs.to.lon, day: result.daysOneWay - 1, note: 'Arrival' },
  ];
}

function renderWeather() {
  const box = $('.weather-box', resultsEl);
  if (!box) return;
  const { inputs, result } = current;
  const today = isoDate(new Date());
  const msg = (icon, text) => `<div class="notice"><i data-lucide="${icon}"></i><span>${text}</span></div>`;

  if (!inputs.date) { box.innerHTML = msg('calendar', 'Add a departure date to see the forecast for each stop.'); return; }
  const startIn = daysBetween(today, inputs.date);
  const endIn = startIn + result.daysOneWay - 1;
  if (startIn < 0) { box.innerHTML = msg('calendar-x', 'That departure date is in the past. Pick an upcoming date for a forecast.'); return; }
  if (endIn > 15) { box.innerHTML = msg('calendar-clock', `Forecasts reach 16 days ahead. Check back after ${fmtDate(addDays(inputs.date, -15 + result.daysOneWay - 1), { month: 'long', day: 'numeric' })}.`); return; }
  if (!current.weather) { box.innerHTML = '<div class="notice"><div class="spinner"></div><span>Loading the forecast…</span></div>'; return; }
  if (current.weather.error) { box.innerHTML = msg('cloud-off', esc(current.weather.error)); return; }

  const deg = units === 'metric' ? '°C' : '°F';
  const cards = weatherPoints().map((p, i) => {
    const d = current.weather.data[i]?.daily;
    const idx = d ? d.time.indexOf(addDays(inputs.date, p.day)) : -1;
    if (idx < 0) return '';
    const w = describeWeather(d.weather_code[idx]);
    const rain = d.precipitation_probability_max[idx] ?? 0;
    const alert = w.warn || rain >= 60;
    return `
      <div class="wx ${alert ? 'alert' : ''}">
        <div class="place">${esc(p.label)}</div>
        <div class="when">${esc(p.note)} · ${fmtDate(d.time[idx])}</div>
        <div class="temp"><i data-lucide="${w.icon}"></i>${Math.round(d.temperature_2m_max[idx])}${deg}<span class="muted"> / ${Math.round(d.temperature_2m_min[idx])}°</span></div>
        <div class="cond">${w.label} · ${rain}% chance of rain</div>
        ${alert ? '<span class="badge warn"><i data-lucide="triangle-alert"></i> Plan for delays</span>' : '<span class="badge good"><i data-lucide="circle-check"></i> Good driving</span>'}
      </div>`;
  }).join('');
  box.innerHTML = `<div class="weather">${cards}</div>`;
}

/** Slow extras that load after the main result: town names for overnight stops + forecast */
async function loadExtras() {
  const plan = current;
  const names = plan.overnight.map(async (n) => {
    if (!n.name) n.name = (await Api.reverse(n.lat, n.lon)) || `Night ${n.night} stop`;
  });

  const { inputs, result } = plan;
  const today = isoDate(new Date());
  let weatherJob = Promise.resolve();
  if (inputs.date && !plan.weather) {
    const startIn = daysBetween(today, inputs.date);
    if (startIn >= 0 && startIn + result.daysOneWay - 1 <= 15) {
      weatherJob = Api.weather(weatherPoints(), inputs.date, addDays(inputs.date, result.daysOneWay - 1), units)
        .then((data) => { plan.weather = { data, units }; })
        .catch((err) => { plan.weather = { error: err.message }; });
    }
  }
  await Promise.all(names);
  if (plan !== current) return;            // user planned another trip meanwhile
  renderItinerary();
  routeLayer?.eachLayer((layer) => {
    const n = plan.overnight.find((o) => layer.options.title === `Night ${o.night}`);
    if (n) layer.setPopupContent(`<strong>Night ${n.night}</strong><br>${esc(n.name)}`);
  });
  await weatherJob;
  if (plan !== current) return;
  if (plan.weather?.units && plan.weather.units !== units) { plan.weather = null; loadExtras(); return; }
  renderWeather();
  icons();
}

/* ----------------------------------------------------------------- Save */
function saveTrip(e) {
  e.preventDefault();
  const name = $('#trip-name').value.trim() || `${shortName(current.inputs.from.label)} → ${shortName(current.inputs.to.label)}`;
  const trips = getTrips();
  const record = {
    id: current.id || uid(),
    name,
    savedAt: new Date().toISOString(),
    inputs: current.inputs,
    result: current.result,
    overnight: current.overnight.map(({ name: n, night }) => ({ name: n, night })),
  };
  const i = trips.findIndex((t) => t.id === record.id);
  if (i >= 0) trips[i] = record; else trips.unshift(record);
  saveTrips(trips);

  current.id = record.id;
  current.name = name;
  history.replaceState(null, '', `plan.html?trip=${encodeURIComponent(record.id)}`);
  const after = $('.after-save', resultsEl);
  after.hidden = false;
  $('.split-link', after).href = `split.html?trip=${encodeURIComponent(record.id)}`;
  $('.save-form button[type="submit"]', resultsEl).innerHTML = '<i data-lucide="save"></i> Update trip';
  icons();
  toast(i >= 0 ? 'Trip updated' : 'Trip saved to My trips');
}

/* ------------------------------------------------------- Load into form */
function loadIntoForm(inp) {
  setPlace(F.from, inp.from);
  setPlace(F.to, inp.to);
  stopsBox.innerHTML = '';
  (inp.stops || []).forEach((s) => addStop(s));
  updateStopButton();
  F.date.value = inp.date || '';
  F.travelers.value = inp.travelers;
  F.roundTrip.checked = !!inp.roundTrip;
  F.vehicle.value = inp.vehicle || 'custom';
  if (inp.mpg) setVehicleFields(inp.mpg, inp.tank);
  else { const v = VEHICLES[inp.vehicle]; setVehicleFields(v[0], v[1]); }
  if (inp.price) F.price.value = round(Units.priceOut(inp.price, units), 2);
  if (inp.hpd) F.hpd.value = inp.hpd;
  F.stay.value = inp.stay ?? 0;
  F.lodging.value = inp.lodging;
  F.food.value = inp.food;
  F.extras.value = inp.extras;
}

function fillExample() {
  const d = new Date();
  d.setDate(d.getDate() + 5);
  loadIntoForm({ ...EXAMPLE, date: isoDate(d) });
}

/* ----------------------------------------------------------------- Boot */
fillDefaults();
attachAutocomplete(F.from);
attachAutocomplete(F.to);
addStopBtn.addEventListener('click', () => addStop());
$('.example-btn').addEventListener('click', () => { fillExample(); plan(); });
form.addEventListener('submit', (e) => { e.preventDefault(); plan(current?.id || null); });

const params = new URLSearchParams(location.search);
const tripId = params.get('trip');
if (tripId) {
  const saved = findTrip(tripId);
  if (saved) {
    loadIntoForm(saved.inputs);
    current = { id: saved.id, name: saved.name };
    plan(saved.id);
  } else {
    toast("That saved trip wasn't found", 'circle-alert');
  }
} else if (params.has('example')) {
  fillExample();
  plan();
}

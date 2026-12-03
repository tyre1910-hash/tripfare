/* ==========================================================================
   Tripfare — My trips page: list, search, sort, compare, delete, export
   ========================================================================== */
'use strict';

const grid = $('.trip-grid');
const searchInput = $('#trip-search');
const sortSelect = $('#trip-sort');
const compareBtn = $('.compare-btn');
const comparePanel = $('.compare-panel');
const MAX_COMPARE = 3;
const selected = new Set();
const shortName = (label) => label.split(',')[0];

const SORTS = {
  newest: (a, b) => b.savedAt.localeCompare(a.savedAt),
  cheapest: (a, b) => a.result.total - b.result.total,
  perperson: (a, b) => a.result.perPerson - b.result.perPerson,
  shortest: (a, b) => a.result.seconds - b.result.seconds,
  longest: (a, b) => b.result.seconds - a.result.seconds,
};

function visibleTrips() {
  const q = searchInput.value.trim().toLowerCase();
  return getTrips()
    .filter((t) => !q || [t.name, t.inputs.from.label, t.inputs.to.label, ...(t.inputs.stops || []).map((s) => s.label)]
      .some((s) => s.toLowerCase().includes(q)))
    .sort(SORTS[sortSelect.value]);
}

function render() {
  const all = getTrips();
  [...selected].forEach((id) => { if (!all.some((t) => t.id === id)) selected.delete(id); });
  $('.toolbar').hidden = !all.length;

  if (!all.length) {
    grid.innerHTML = `
      <div class="empty">
        <i data-lucide="map"></i>
        <h2>No saved trips yet</h2>
        <p>Plan a trip and press <strong>Save trip</strong>. It will show up here so you can compare it with other options.</p>
        <a class="btn btn-primary" href="plan.html"><i data-lucide="navigation"></i> Plan your first trip</a>
      </div>`;
    comparePanel.hidden = true;
    icons();
    return;
  }

  const trips = visibleTrips();
  $('.trip-status').textContent = `Showing ${trips.length} of ${all.length} trips`;
  grid.innerHTML = trips.length ? trips.map(card).join('') : '<div class="empty"><i data-lucide="search-x"></i><h2>No matches</h2><p>Try another name or city.</p></div>';
  updateCompareButton();
  icons();
}

function card(t) {
  const r = t.result;
  const i = t.inputs;
  const isSel = selected.has(t.id);
  const via = (i.stops || []).length ? ` · via ${i.stops.map((s) => esc(shortName(s.label))).join(', ')}` : '';
  return `
    <article class="card trip-card ${isSel ? 'selected' : ''}" aria-labelledby="t-${esc(t.id)}">
      <div class="trip-top">
        <div>
          <h3 id="t-${esc(t.id)}">${esc(t.name)}</h3>
          <div class="trip-route">${esc(shortName(i.from.label))} <i data-lucide="arrow-right"></i> ${esc(shortName(i.to.label))}${via}</div>
        </div>
        <label class="check" title="Select to compare">
           <input type="checkbox" data-select="${esc(t.id)}" ${isSel ? 'checked' : ''} aria-label="Compare ${esc(t.name)}">
        </label>
      </div>
      <div class="chips">
        ${i.date ? `<span class="badge"><i data-lucide="calendar"></i> ${fmtDate(i.date)}</span>` : ''}
        <span class="badge"><i data-lucide="users"></i> ${num(i.travelers)}</span>
        <span class="badge">${i.roundTrip ? '<i data-lucide="repeat"></i> Round trip' : '<i data-lucide="arrow-right"></i> One way'}</span>
      </div>
      <div class="mini-stats">
        <div><span>Total cost</span><b>${money(r.total, 0)}</b></div>
        <div><span>Per person</span><b>${money(r.perPerson, 0)}</b></div>
        <div><span>Distance</span><b>${Units.dist(r.miles)}</b></div>
        <div><span>Drive time</span><b>${duration(r.seconds)}</b></div>
      </div>
      <div class="trip-actions">
        <a class="btn btn-sm" href="plan.html?trip=${encodeURIComponent(t.id)}"><i data-lucide="folder-open"></i> Open</a>
        <a class="btn btn-sm" href="split.html?trip=${encodeURIComponent(t.id)}"><i data-lucide="hand-coins"></i> Split</a>
        <button type="button" class="btn btn-sm btn-ghost btn-danger" data-delete="${esc(t.id)}"><i data-lucide="trash-2"></i> Delete</button>
      </div>
    </article>`;
}

function updateCompareButton() {
  $('.sel-count').textContent = selected.size;
  compareBtn.disabled = selected.size < 2;
}

function renderCompare() {
  const trips = getTrips().filter((t) => selected.has(t.id));
  if (trips.length < 2) { comparePanel.hidden = true; return; }
  const rows = [
    ['Total cost', (t) => t.result.total, (v) => money(v, 0), 'min'],
    ['Per person', (t) => t.result.perPerson, (v) => money(v, 0), 'min'],
    ['Fuel', (t) => t.result.fuel, (v) => money(v, 0), 'min'],
    ['Lodging', (t) => t.result.lodging, (v) => money(v, 0), 'min'],
    ['Food', (t) => t.result.food, (v) => money(v, 0), 'min'],
    ['Distance', (t) => t.result.miles, (v) => Units.dist(v), 'min'],
    ['Drive time', (t) => t.result.seconds, (v) => duration(v), 'min'],
    ['Nights away', (t) => t.result.lodgingNights, (v) => v, null],
    ['Fuel economy', (t) => t.inputs.mpg, (v) => `${round(Units.effOut(v), 1)} ${Units.effLabel()}`, isMetric() ? 'min' : 'max'],
    ['CO₂', (t) => t.result.co2kg, (v) => `${num(v)} kg`, 'min'],
  ];
  $('.compare-table').innerHTML = `
    <table class="compare">
      <caption class="sr-only">Comparison of selected trips</caption>
      <thead><tr><th scope="col">Metric</th>${trips.map((t) => `<th scope="col" class="num">${esc(t.name)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label, get, fmt, best]) => {
        let vals = trips.map(get);
        if (label === 'Fuel economy' && isMetric()) vals = vals.map((v) => -v); // higher mpg = lower L/100km
        const target = best === 'min' ? Math.min(...vals) : best === 'max' ? Math.max(...vals) : null;
        const unique = vals.filter((v) => v === target).length < vals.length;
        return `<tr><th scope="row">${label}</th>${trips.map((t) => {
          const v = get(t);
          const cmp = label === 'Fuel economy' && isMetric() ? -v : v;
          const isBest = target !== null && unique && Math.abs(cmp - target) < 1e-9;
          return `<td class="num ${isBest ? 'best' : ''}">${fmt(v)}</td>`;
        }).join('')}</tr>`;
      }).join('')}</tbody>
    </table>`;
  comparePanel.hidden = false;
}

/* ------------------------------------------------------------- Events */
searchInput.addEventListener('input', render);
sortSelect.addEventListener('change', () => { Store.set('tripSort', sortSelect.value); render(); });

grid.addEventListener('change', (e) => {
  const box = e.target.closest('[data-select]');
  if (!box) return;
  const id = box.dataset.select;
  if (box.checked) {
    if (selected.size >= MAX_COMPARE) {
      box.checked = false;
      toast(`You can compare up to ${MAX_COMPARE} trips`, 'circle-alert');
      return;
    }
    selected.add(id);
  } else {
    selected.delete(id);
  }
  box.closest('.trip-card').classList.toggle('selected', box.checked);
  updateCompareButton();
  if (!comparePanel.hidden) renderCompare();
});

grid.addEventListener('click', (e) => {
  const del = e.target.closest('[data-delete]');
  if (!del) return;
  const trip = findTrip(del.dataset.delete);
  if (!trip || !confirm(`Delete "${trip.name}"? This cannot be undone.`)) return;
  saveTrips(getTrips().filter((t) => t.id !== trip.id));
  selected.delete(trip.id);
  render();
  if (!comparePanel.hidden) renderCompare();
  toast('Trip deleted');
});

compareBtn.addEventListener('click', () => {
  renderCompare();
  comparePanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  icons();
});
$('.close-compare').addEventListener('click', () => { comparePanel.hidden = true; });

$('.export-btn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(getTrips(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tripfare-trips-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Trips exported');
});

/* Import: the file is untrusted, so every field is type-checked and rebuilt */
const numOr = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const str = (v, max = 120) => String(v ?? '').slice(0, max);
const place = (p) => ({ label: str(p?.label), lat: numOr(p?.lat), lon: numOr(p?.lon) });
function sanitizeTrip(t) {
  if (!t || typeof t !== 'object' || !t.inputs?.from || !t.inputs?.to || !t.result) return null;
  const i = t.inputs;
  const r = t.result;
  const resultKeys = ['oneWayMiles', 'oneWaySec', 'miles', 'seconds', 'daysOneWay', 'drivingDays', 'roadNights', 'lodgingNights',
    'tripDays', 'gallons', 'fuel', 'lodging', 'food', 'extras', 'total', 'perPerson', 'fuelStops', 'co2kg'];
  return {
    id: /^[\w-]{1,64}$/.test(t.id) ? t.id : uid(),
    name: str(t.name, 60) || 'Imported trip',
    savedAt: Number.isNaN(Date.parse(t.savedAt)) ? new Date().toISOString() : new Date(t.savedAt).toISOString(),
    inputs: {
      from: place(i.from), to: place(i.to), stops: (Array.isArray(i.stops) ? i.stops : []).slice(0, 3).map(place),
      date: /^\d{4}-\d{2}-\d{2}$/.test(i.date) ? i.date : null,
      travelers: Math.min(12, Math.max(1, Math.round(numOr(i.travelers, 1)))), roundTrip: !!i.roundTrip,
      vehicle: str(i.vehicle, 20), mpg: numOr(i.mpg, 30), price: numOr(i.price, 3.25), tank: numOr(i.tank, 15),
      hpd: numOr(i.hpd, 8), stay: numOr(i.stay), lodging: numOr(i.lodging), food: numOr(i.food), extras: numOr(i.extras),
    },
    result: Object.fromEntries(resultKeys.map((k) => [k, numOr(r[k])])),
    overnight: [],
  };
}

$('.import-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('too big');
    const data = JSON.parse(await file.text());
    const incoming = (Array.isArray(data) ? data : [data]).map(sanitizeTrip).filter(Boolean);
    if (!incoming.length) throw new Error('no trips');
    const trips = getTrips();
    let added = 0;
    incoming.forEach((t) => {
      if (trips.some((x) => x.id === t.id)) t.id = uid();     // never overwrite an existing trip
      trips.unshift(t);
      added++;
    });
    if (saveTrips(trips) !== false) toast(`Imported ${added} trip${added === 1 ? '' : 's'}`);
    render();
  } catch {
    toast("That file isn't a Tripfare trip export", 'circle-alert');
  }
});

document.addEventListener('settings:change', () => { render(); if (!comparePanel.hidden) renderCompare(); });

/* --------------------------------------------------------------- Boot */
sortSelect.value = Store.get('tripSort', 'newest');
render();

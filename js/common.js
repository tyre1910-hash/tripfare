/* ==========================================================================
   Tripfare — shared helpers used on every page
   (storage, settings, units, formatting, theme, nav, toasts, preferences)
   ========================================================================== */
'use strict';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const icons = () => window.lucide && window.lucide.createIcons();

/* ---------- localStorage wrapper ---------- */
const Store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem('tripfare:' + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  },
  set(key, value) {
    try {
      localStorage.setItem('tripfare:' + key, JSON.stringify(value));
      return true;
    } catch {
      // Storage full or blocked (e.g. private browsing): keep working, but tell the user
      if (typeof toast === 'function') toast("Couldn't save. Your browser's storage is full or blocked.", 'circle-alert');
      return false;
    }
  },
  remove(key) { localStorage.removeItem('tripfare:' + key); },
};

/* ---------- Settings (saved user preferences) ----------
   Vehicle numbers are always stored in US units (mpg, $/gal, gal) and
   converted for display when the user picks metric. */
const DEFAULT_SETTINGS = { units: 'imperial', theme: 'auto', mpg: 30, gasPrice: 3.25, hoursPerDay: 8 };
const getSettings = () => ({ ...DEFAULT_SETTINGS, ...Store.get('settings', {}) });
function saveSettings(next) {
  const prev = getSettings();
  Store.set('settings', next);
  applyTheme();
  document.dispatchEvent(new CustomEvent('settings:change', { detail: { prev, next } }));
}

/* ---------- Trips ---------- */
const getTrips = () => Store.get('trips', []);
const saveTrips = (trips) => Store.set('trips', trips);   // returns false if storage failed
const findTrip = (id) => getTrips().find((t) => t.id === id);

/* ---------- Units & formatting ---------- */
const L_PER_GAL = 3.78541;
const KM_PER_MI = 1.609344;
const isMetric = (u = getSettings().units) => u === 'metric';

const Units = {
  effLabel: (u) => (isMetric(u) ? 'L/100km' : 'MPG'),
  priceLabel: (u) => (isMetric(u) ? '$/L' : '$/gal'),
  volLabel: (u) => (isMetric(u) ? 'L' : 'gal'),
  distLabel: (u) => (isMetric(u) ? 'km' : 'mi'),
  // display <-> canonical (US) conversions
  effOut: (mpg, u) => (isMetric(u) ? 235.215 / mpg : mpg),
  effIn: (v, u) => (isMetric(u) ? 235.215 / v : v),
  priceOut: (p, u) => (isMetric(u) ? p / L_PER_GAL : p),
  priceIn: (v, u) => (isMetric(u) ? v * L_PER_GAL : v),
  volOut: (g, u) => (isMetric(u) ? g * L_PER_GAL : g),
  volIn: (v, u) => (isMetric(u) ? v / L_PER_GAL : v),
  dist: (mi, d = 0) => (isMetric() ? `${num(mi * KM_PER_MI, d)} km` : `${num(mi, d)} mi`),
  vol: (gal, d = 1) => (isMetric() ? `${num(gal * L_PER_GAL, d)} L` : `${num(gal, d)} gal`),
};

const num = (n, d = 0) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (n, d = 2) => Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d });
function duration(sec) {
  const mins = Math.round(sec / 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h} h ${m} m` : `${m} min`;
}
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const initials = (name) => name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const fmtDate = (iso, opts = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('en-US', opts);

/* ---------- Theme ---------- */
const resolveTheme = (t) => (t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t);
function applyTheme() {
  const theme = resolveTheme(getSettings().theme);
  document.documentElement.dataset.theme = theme;
  const btn = $('#theme-btn');
  if (btn) {
    btn.innerHTML = `<i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}"></i>`;
    btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    icons();
  }
  document.dispatchEvent(new CustomEvent('theme:change', { detail: theme }));
}

/* ---------- Toasts ---------- */
function toast(message, icon = 'circle-check') {
  let host = $('.toast-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'toast-host';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.append(host);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<i data-lucide="${icon}"></i><span>${esc(message)}</span>`;
  host.append(el);
  icons();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2800);
}

/* ---------- Preferences dialog ---------- */
function buildSettingsDialog() {
  const dlg = document.createElement('dialog');
  dlg.id = 'settings-dialog';
  dlg.setAttribute('aria-labelledby', 'settings-title');
  dlg.innerHTML = `
  <form id="settings-form" novalidate>
    <div class="dialog-body">
      <div class="card-head">
        <h2 id="settings-title">Preferences</h2>
        <button type="button" class="icon-btn" data-close aria-label="Close preferences"><i data-lucide="x"></i></button>
      </div>
      <fieldset>
        <legend class="label">Units</legend>
        <div class="segmented">
          <label><input type="radio" name="units" value="imperial"><span>Miles · gallons</span></label>
          <label><input type="radio" name="units" value="metric"><span>Kilometers · liters</span></label>
        </div>
      </fieldset>
      <fieldset>
        <legend class="label">Theme</legend>
        <div class="segmented">
          <label><input type="radio" name="theme" value="light"><span>Light</span></label>
          <label><input type="radio" name="theme" value="auto"><span>System</span></label>
          <label><input type="radio" name="theme" value="dark"><span>Dark</span></label>
        </div>
      </fieldset>
      <div class="row">
        <div class="field">
          <label for="set-eff">Default fuel economy</label>
          <div class="input-unit"><input id="set-eff" name="eff" type="number" step="0.1" min="1" required><span data-u="eff"></span></div>
        </div>
        <div class="field">
          <label for="set-price">Default gas price</label>
          <div class="input-unit"><input id="set-price" name="price" type="number" step="0.01" min="0.01" required><span data-u="price"></span></div>
        </div>
      </div>
      <div class="field">
        <label for="set-hpd">Max driving hours per day</label>
        <input id="set-hpd" name="hpd" type="number" min="2" max="16" step="0.5" required>
      </div>
      <p class="hint">Preferences and trips are saved in this browser only.</p>
    </div>
    <div class="dialog-foot">
      <button type="button" class="btn btn-ghost" data-close>Cancel</button>
      <button type="submit" class="btn btn-primary">Save preferences</button>
    </div>
  </form>`;
  document.body.append(dlg);

  const form = $('#settings-form', dlg);
  let shownUnits = 'imperial';
  const setUnitLabels = (u) => {
    $('[data-u="eff"]', dlg).textContent = Units.effLabel(u);
    $('[data-u="price"]', dlg).textContent = Units.priceLabel(u);
  };

  // Convert the numbers in place when the user flips units inside the dialog
  form.units.forEach((r) => r.addEventListener('change', () => {
    const next = form.units.value;
    const mpg = Units.effIn(+form.eff.value || 30, shownUnits);
    const price = Units.priceIn(+form.price.value || 3.25, shownUnits);
    form.eff.value = round(Units.effOut(mpg, next), 1);
    form.price.value = round(Units.priceOut(price, next), 2);
    shownUnits = next;
    setUnitLabels(next);
  }));

  dlg.open_ = () => {
    const s = getSettings();
    shownUnits = s.units;
    form.units.value = s.units;
    form.theme.value = s.theme;
    form.eff.value = round(Units.effOut(s.mpg, s.units), 1);
    form.price.value = round(Units.priceOut(s.gasPrice, s.units), 2);
    form.hpd.value = s.hoursPerDay;
    setUnitLabels(s.units);
    dlg.showModal();
    icons();
  };

  $$('[data-close]', dlg).forEach((b) => b.addEventListener('click', () => dlg.close()));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const u = form.units.value;
    saveSettings({
      units: u,
      theme: form.theme.value,
      mpg: round(Units.effIn(+form.eff.value, u), 2),
      gasPrice: round(Units.priceIn(+form.price.value, u), 3),
      hoursPerDay: +form.hpd.value,
    });
    dlg.close();
    toast('Preferences saved');
  });
  return dlg;
}

/* ---------- Page boot ---------- */
(function initCommon() {
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getSettings().theme === 'auto') applyTheme();
  });

  $('#theme-btn')?.addEventListener('click', () => {
    const s = getSettings();
    const current = resolveTheme(s.theme);
    saveSettings({ ...s, theme: current === 'dark' ? 'light' : 'dark' });
  });

  const dlg = buildSettingsDialog();
  $('#settings-btn')?.addEventListener('click', () => dlg.open_());

  const toggle = $('.nav-toggle');
  const nav = $('.site-nav');
  toggle?.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav?.classList.contains('open')) { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
  });

  $$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
  icons();
})();

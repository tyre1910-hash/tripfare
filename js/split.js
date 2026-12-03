/* ==========================================================================
   Tripfare — Split costs page
   All money math is done in whole cents to avoid floating-point drift.
   ========================================================================== */
'use strict';

const CATEGORIES = {
  fuel: { label: 'Fuel', icon: 'fuel' },
  lodging: { label: 'Lodging', icon: 'bed-double' },
  food: { label: 'Food & drinks', icon: 'utensils' },
  activities: { label: 'Activities', icon: 'ticket' },
  tolls: { label: 'Tolls & parking', icon: 'circle-parking' },
  other: { label: 'Other', icon: 'receipt' },
};
const PALETTE_SIZE = 8;

let state = Store.get('split', null) || { people: [{ id: uid(), name: 'You', color: 0 }], expenses: [] };
const save = () => Store.set('split', state);
const person = (id) => state.people.find((p) => p.id === id);
const avatar = (p) => `<span class="avatar pc-${p.color % PALETTE_SIZE}" aria-hidden="true">${esc(initials(p.name))}</span>`;
const cents = (n) => Math.round(n * 100);
const dollars = (c) => money(c / 100);

/* --------------------------------------------------------------- Math */
function computeBalances() {
  const map = Object.fromEntries(state.people.map((p) => [p.id, { paid: 0, share: 0 }]));
  for (const e of state.expenses) {
    const among = e.among.filter((id) => map[id]);
    if (!among.length || !map[e.paidBy]) continue;
    const total = cents(e.amount);
    map[e.paidBy].paid += total;
    const base = Math.floor(total / among.length);
    let remainder = total - base * among.length;   // leftover cents go to the first people
    among.forEach((id) => { map[id].share += base + (remainder-- > 0 ? 1 : 0); });
  }
  return state.people.map((p) => ({ ...p, ...map[p.id], net: map[p.id].paid - map[p.id].share }));
}

/** Greedy settle-up: biggest debtor pays biggest creditor until everyone is at zero. */
function computeSettlements(balances) {
  const creditors = balances.filter((b) => b.net > 0).map((b) => ({ p: b, amt: b.net })).sort((a, b) => b.amt - a.amt);
  const debtors = balances.filter((b) => b.net < 0).map((b) => ({ p: b, amt: -b.net })).sort((a, b) => b.amt - a.amt);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const x = Math.min(debtors[i].amt, creditors[j].amt);
    if (x > 0) out.push({ from: debtors[i].p, to: creditors[j].p, amt: x });
    debtors[i].amt -= x;
    creditors[j].amt -= x;
    if (debtors[i].amt === 0) i++;
    if (creditors[j].amt === 0) j++;
  }
  return out;
}

/* ------------------------------------------------------------- People */
function addPerson(name) {
  name = name.trim();
  if (!name) return false;
  if (state.people.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    toast(`${name} is already on the list`, 'circle-alert');
    return false;
  }
  const color = state.people.reduce((m, p) => Math.max(m, p.color), -1) + 1;
  state.people.push({ id: uid(), name, color });
  return true;
}

function removePerson(id) {
  const p = person(id);
  const involved = state.expenses.filter((e) => e.paidBy === id || e.among.includes(id));
  if (involved.length && !confirm(`Remove ${p.name}? Expenses they paid will be deleted, and they'll be taken out of shared ones.`)) return;
  state.people = state.people.filter((x) => x.id !== id);
  state.expenses = state.expenses
    .filter((e) => e.paidBy !== id)
    .map((e) => ({ ...e, among: e.among.filter((x) => x !== id) }))
    .filter((e) => e.among.length);
  save();
  render();
  toast(`${p.name} removed`);
}

/* ------------------------------------------------------------ Render */
function renderPeople() {
  $('.people-count').textContent = `${state.people.length} ${state.people.length === 1 ? 'person' : 'people'}`;
  $('.people-list').innerHTML = state.people.map((p) => `
    <li class="chip">${avatar(p)}<span>${esc(p.name)}</span>
      <button type="button" data-remove="${p.id}" aria-label="Remove ${esc(p.name)}"><i data-lucide="x"></i></button>
    </li>`).join('');
}

function renderExpenseForm() {
  const payer = $('#exp-payer');
  const prev = payer.value;
  payer.innerHTML = state.people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  if (person(prev)) payer.value = prev;
  $('.among-list').innerHTML = state.people.map((p) => `
    <label class="check"><input type="checkbox" name="among" value="${p.id}" checked> ${esc(p.name)}</label>`).join('');
}

function renderSummary(balances) {
  const total = state.expenses.reduce((s, e) => s + cents(e.amount), 0);
  const per = state.people.length ? total / state.people.length : 0;
  const top = [...balances].sort((a, b) => b.paid - a.paid)[0];
  $('.summary-stats').innerHTML = `
    <div class="stat hero-stat"><div class="k"><i data-lucide="wallet"></i> Group total</div><div class="v">${dollars(total)}</div><div class="s">${state.expenses.length} expense${state.expenses.length === 1 ? '' : 's'}</div></div>
    <div class="stat"><div class="k"><i data-lucide="user"></i> Average per person</div><div class="v">${dollars(per)}</div><div class="s">Across ${state.people.length} ${state.people.length === 1 ? 'person' : 'people'}</div></div>
    <div class="stat"><div class="k"><i data-lucide="trophy"></i> Paid the most</div><div class="v">${top && top.paid ? esc(top.name) : '—'}</div><div class="s">${top && top.paid ? dollars(top.paid) : 'No expenses yet'}</div></div>`;
}

function renderSettle(balances) {
  const box = $('.settle-box');
  if (!state.expenses.length) {
    box.innerHTML = '<div class="notice"><i data-lucide="info"></i><span>Add an expense and the payments needed to settle up will show here.</span></div>';
    return;
  }
  const list = computeSettlements(balances);
  if (!list.length) {
    box.innerHTML = '<div class="notice"><i data-lucide="party-popper"></i><span>Everyone is even. Nobody owes anything.</span></div>';
    return;
  }
  box.innerHTML = `<ul class="settle">${list.map((s) => `
    <li>${avatar(s.from)}<strong>${esc(s.from.name)}</strong>
      <i data-lucide="arrow-right"></i>${avatar(s.to)}<strong>${esc(s.to.name)}</strong>
      <b class="amt">${dollars(s.amt)}</b></li>`).join('')}</ul>
    <p class="hint">${list.length} payment${list.length === 1 ? '' : 's'} settles everyone.</p>`;
}

function renderBalances(balances) {
  const box = $('.balances');
  const maxAbs = Math.max(1, ...balances.map((b) => Math.abs(b.net)));
  box.innerHTML = balances.map((b) => `
    <div class="balance-row">
      <div class="who">${avatar(b)}<span>${esc(b.name)}</span></div>
      <div class="balance-track" role="img" aria-label="${esc(b.name)}: ${b.net >= 0 ? 'is owed' : 'owes'} ${dollars(Math.abs(b.net))}">
        <div class="balance-fill ${b.net >= 0 ? 'pos' : 'neg'}" data-pct="${(Math.abs(b.net) / maxAbs) * 50}"></div>
      </div>
      <div class="num ${b.net > 0 ? 'amt-pos' : b.net < 0 ? 'amt-neg' : ''}">${b.net > 0 ? '+' : b.net < 0 ? '−' : ''}${dollars(Math.abs(b.net))}</div>
    </div>`).join('');
  // Bar widths are data-driven, so JS sets them
  $$('.balance-fill', box).forEach((el) => { el.style.width = `${el.dataset.pct}%`; });
}

function renderExpenses() {
  const box = $('.expense-table');
  if (!state.expenses.length) {
    box.innerHTML = '<div class="empty"><i data-lucide="receipt"></i><h3>No expenses yet</h3><p>Add one above, or import the cost estimate from a saved trip.</p></div>';
    return;
  }
  const total = state.expenses.reduce((s, e) => s + cents(e.amount), 0);
  box.innerHTML = `
    <table>
      <caption class="sr-only">All expenses</caption>
      <thead><tr><th scope="col">Expense</th><th scope="col">Paid by</th><th scope="col">Split between</th><th scope="col" class="num">Amount</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${state.expenses.map((e) => {
        const cat = CATEGORIES[e.category] || CATEGORIES.other;
        const payer = person(e.paidBy);
        const among = e.among.map(person).filter(Boolean);
        return `<tr>
          <td><div class="cell-flex"><span class="cat-ico" title="${cat.label}"><i data-lucide="${cat.icon}"></i></span><div>${esc(e.desc)}<br><small class="muted">${cat.label}</small></div></div></td>
          <td><div class="cell-flex">${payer ? avatar(payer) + esc(payer.name) : '—'}</div></td>
          <td>${among.length === state.people.length ? 'Everyone' : esc(among.map((p) => p.name).join(', '))}</td>
          <td class="num">${dollars(cents(e.amount))}</td>
          <td class="num"><button type="button" class="icon-btn danger" data-del="${e.id}" aria-label="Delete ${esc(e.desc)}"><i data-lucide="trash-2"></i></button></td>
        </tr>`;
      }).join('')}</tbody>
      <tfoot><tr><td colspan="3">Total</td><td class="num">${dollars(total)}</td><td></td></tr></tfoot>
    </table>`;
}

function renderImport() {
  const trips = getTrips();
  const box = $('.import-box');
  if (!trips.length) {
    box.innerHTML = '<p class="hint">No saved trips yet. <a href="plan.html">Plan a trip</a> and save it to import its cost estimate here.</p>';
    return;
  }
  const preselect = new URLSearchParams(location.search).get('trip');
  box.innerHTML = `
    <div class="field">
      <label for="import-trip">Saved trip</label>
      <select id="import-trip">${trips.map((t) => `<option value="${t.id}" ${t.id === preselect ? 'selected' : ''}>${esc(t.name)} · ${money(t.result.total, 0)}</option>`).join('')}</select>
    </div>
    <button type="button" class="btn btn-block import-btn"><i data-lucide="download"></i> Add this trip's estimated costs</button>
    <p class="hint">Adds fuel, lodging, food and extras as expenses paid by the first traveler and split evenly. You can delete or edit them afterward.</p>`;
}

function render() {
  const balances = computeBalances();
  renderPeople();
  renderExpenseForm();
  renderSummary(balances);
  renderSettle(balances);
  renderBalances(balances);
  renderExpenses();
  icons();
}

/* ------------------------------------------------------------- Events */
$('.add-person-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#person-name');
  if (addPerson(input.value)) {
    save();
    render();
    input.value = '';
  }
  input.focus();
});

$('.people-list').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-remove]');
  if (!btn) return;
  if (state.people.length === 1) { toast('A trip needs at least one traveler', 'circle-alert'); return; }
  removePerson(btn.dataset.remove);
});

$('.expense-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const desc = $('#exp-desc');
  const amount = $('#exp-amount');
  const among = $$('input[name="among"]:checked').map((c) => c.value);
  if (!desc.value.trim()) { desc.focus(); toast('Describe the expense', 'circle-alert'); return; }
  if (!(+amount.value > 0)) { amount.focus(); toast('Enter an amount above $0', 'circle-alert'); return; }
  if (!among.length) { toast('Pick at least one person to split with', 'circle-alert'); return; }
  state.expenses.unshift({
    id: uid(), desc: desc.value.trim(), amount: Math.round(+amount.value * 100) / 100,
    category: $('#exp-cat').value, paidBy: $('#exp-payer').value, among,
  });
  save();
  render();
  e.target.reset();
  renderExpenseForm();
  desc.focus();
  toast('Expense added');
});

$('.expense-table').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-del]');
  if (!btn) return;
  state.expenses = state.expenses.filter((x) => x.id !== btn.dataset.del);
  save();
  render();
  toast('Expense deleted');
});

$('.import-box').addEventListener('click', (e) => {
  if (!e.target.closest('.import-btn')) return;
  const trip = findTrip($('#import-trip').value);
  if (!trip) return;
  // Make sure there are as many travelers as the trip planned for
  let added = 0;
  for (let n = state.people.length + 1; state.people.length < trip.inputs.travelers; n++) {
    if (addPerson(`Traveler ${n}`)) added++;
  }
  const everyone = state.people.map((p) => p.id);
  const payer = state.people[0].id;
  const r = trip.result;
  [['fuel', 'Fuel', r.fuel], ['lodging', 'Lodging', r.lodging], ['food', 'Food', r.food], ['tolls', 'Tolls & extras', r.extras]]
    .filter(([, , v]) => v > 0)
    .forEach(([category, label, v]) => state.expenses.push({
      id: uid(), desc: `${label} (${trip.name})`, amount: Math.round(v * 100) / 100, category, paidBy: payer, among: everyone,
    }));
  save();
  render();
  toast(added ? `Trip costs imported, and ${added} traveler${added === 1 ? '' : 's'} added. Rename them anytime.` : 'Trip costs imported');
});

$('.copy-btn').addEventListener('click', async () => {
  const balances = computeBalances();
  const total = state.expenses.reduce((s, e) => s + cents(e.amount), 0);
  const lines = [
    `Tripfare trip split: ${dollars(total)} total, ${state.expenses.length} expenses`,
    '',
    ...computeSettlements(balances).map((s) => `• ${s.from.name} pays ${s.to.name} ${dollars(s.amt)}`),
  ];
  if (lines.length === 2) lines.push('Everyone is even!');
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    toast('Summary copied to clipboard');
  } catch {
    toast("Couldn't copy. Your browser blocked clipboard access.", 'circle-alert');
  }
});

$('.reset-btn').addEventListener('click', () => {
  if (!confirm('Clear all travelers and expenses? This cannot be undone.')) return;
  state = { people: [{ id: uid(), name: 'You', color: 0 }], expenses: [] };
  save();
  render();
  toast('Started over');
});

/* --------------------------------------------------------------- Boot */
$('#exp-cat').innerHTML = Object.entries(CATEGORIES).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('');
renderImport();
render();
if (new URLSearchParams(location.search).get('trip') && getTrips().length) {
  $('.import-btn')?.focus();
  toast('Trip selected. Press "Add this trip\'s estimated costs" to import it.', 'info');
}

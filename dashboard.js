/* Dashboard: tracked items, matching rules, review list and the sold-price chart. */
const M = self.SPT_match;
const G = self.SPT_groups;

// ---------- storage (chrome.storage in the extension; localStorage demo when opened as a plain file) ----------
const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
const store = hasChrome ? {
  get: (k) => chrome.storage.local.get(k),
  set: (o) => chrome.storage.local.set(o),
  remove: (k) => chrome.storage.local.remove(k),
  onChange: (fn) => chrome.storage.onChanged.addListener((c, area) => area === 'local' && fn()),
  openSearch: (t) => chrome.runtime.sendMessage({ type: 'openSearch', trackerId: t.id, url: searchUrl(t) }),
  getRun: async () => (await chrome.storage.session.get('run')).run || null,
} : devStore();

function searchUrl(t) {
  const u = new URL('https://www.ebay.co.uk/sch/i.html');
  u.searchParams.set('_nkw', t.query);
  if (t.categoryId) u.searchParams.set('_sacat', t.categoryId);
  u.searchParams.set('LH_Sold', '1');
  u.searchParams.set('LH_Complete', '1');
  u.searchParams.set('_ipg', '240'); // 240 results per page: fewer pages to click through
  u.searchParams.set('_sop', '13'); // newest first
  return u.href;
}

const DEFAULT_EXCLUDE = 'box only, empty box, faulty, spares, repair, repairs, for parts, not working, broken, cracked, read description, case only, skin, screen protector, manual only, dock only, charger only, replacement, shell, housing';

// ---------- state ----------
let trackers = {};
let groups = []; // paths such as "Phones/Gaming" (lib/groups.js)
let listings = {}; // listings for the selected tracker
let allListings = {}; // every tracker's listings, by storage key ('L:' + id)
let selected = null;
let run = null; // the group check that is going, or the last one (background.js)
const ui = { range: 'all', tab: 'in', q: '', limit: 100, folded: [] };
try { Object.assign(ui, JSON.parse(localStorage.getItem('spt-ui') || '{}'), { q: '', limit: 100 }); } catch {}
const saveUi = () => { try { localStorage.setItem('spt-ui', JSON.stringify({ range: ui.range, tab: ui.tab, folded: ui.folded, selected })); } catch {} };

// ---------- helpers ----------
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
const S = (tag, attrs) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  return el;
};
const gbp = (n, dp) => n == null ? '—' : '£' + n.toLocaleString('en-GB', { minimumFractionDigits: dp ?? (n % 1 ? 2 : 0), maximumFractionDigits: dp ?? 2 });
const gbp0 = (n) => gbp(Math.round(n), 0);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (iso) => { const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS[m - 1]} ${y}`; };
const fmtMonth = (ym) => { const [y, m] = ym.split('-'); return `${MONTHS[m - 1]} ${y}`; };
const ts = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +(iso.slice(8, 10) || 1));
const newId = () => Math.random().toString(36).slice(2, 10);

// ---------- loading ----------
async function load() {
  const r = await store.get(['trackers', 'groups']);
  trackers = r.trackers || {};
  groups = r.groups || [];
  run = hasChrome ? await store.getRun() : null;
  if (!selected) { try { selected = JSON.parse(localStorage.getItem('spt-ui') || '{}').selected; } catch {} }
  if (!trackers[selected]) selected = Object.keys(trackers)[0] || null;
  allListings = await store.get(Object.keys(trackers).map((id) => 'L:' + id));
  listings = allListings['L:' + selected] || {};
  render();
}

function render() {
  renderSide();
  renderMain();
}

function evaluate(t, ls) {
  return Object.values(ls).map((l) => ({ l, d: M.decide(l, t) }));
}

// Counted sales inside the chosen time range, oldest first.
function salesInRange(evaluated) {
  const cutoff = ui.range === 'all' ? null : (() => {
    const d = new Date(); d.setUTCMonth(d.getUTCMonth() - +ui.range); return d.toISOString().slice(0, 10);
  })();
  return evaluated
    .filter((x) => x.d.included && (!cutoff || x.l.soldDate >= cutoff))
    .map((x) => ({ ...x.l, price: x.d.price }))
    .sort((a, b) => a.soldDate.localeCompare(b.soldDate));
}
const average = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// ---------- alerts on/off switch (sidebar and profile header) ----------
const hasAlertPrice = (t) => +t.dealPrice > 0;
const alertsOn = (t) => t.enabled !== false && hasAlertPrice(t);
function alertSwitch(t) {
  const on = alertsOn(t), usable = hasAlertPrice(t);
  return h('button', {
    class: 'switch', role: 'switch', 'aria-checked': on ? 'true' : 'false', disabled: !usable,
    title: !usable ? 'Set an alert price to turn alerts on.' : on ? 'Deal alerts on. Click to turn off.' : 'Deal alerts off. Click to turn on.',
    onclick: async (e) => {
      e.stopPropagation();
      trackers[t.id] = { ...trackers[t.id], enabled: !alertsOn(t) };
      await store.set({ trackers });
      if (!hasChrome) load();
    },
  }, h('span', { class: 'knob' }));
}

// The alert price box at the top of a profile. A valid number turns alerts on; clearing it turns them off.
function alertPriceBox(t) {
  const input = h('input', { type: 'number', min: '1', step: '1', placeholder: 'e.g. 450', value: hasAlertPrice(t) ? String(t.dealPrice) : '', 'aria-label': 'Alert at or under this price in pounds' });
  input.addEventListener('change', async () => {
    const v = Math.round(+input.value * 100) / 100;
    const valid = input.value.trim() !== '' && Number.isFinite(v) && v > 0;
    trackers[t.id] = { ...trackers[t.id], dealPrice: valid ? v : 0, enabled: valid };
    await store.set({ trackers });
    if (!hasChrome) load();
  });
  return h('label', { class: 'alert-price' }, 'Alert at or under £', input);
}

// ---------- sidebar ----------
// Same sales and time range as the price tiles, so the two always agree.
function priceText(t) {
  const prices = salesInRange(evaluate(t, allListings['L:' + t.id] || {})).map((s) => s.price);
  if (prices.length) return `Avg ${gbp0(average(prices))} · Median ${gbp0(M.median(prices))}`;
  return t.lastChecked ? 'No sales' : 'Not checked yet';
}

function itemRow(t) {
  return h('li', {
    class: 'tr', draggable: 'true',
    ondragstart: (e) => { e.stopPropagation(); startDrag(e, { item: t.id }); },
    ondragend: endDrag,
  }, h('button', {
    'aria-current': t.id === selected ? 'true' : 'false',
    onclick: async () => { selected = t.id; ui.q = ''; ui.limit = 100; saveUi(); await load(); },
  }, t.name, h('span', { class: 'sub' }, priceText(t))),
  alertSwitch(t));
}

function groupRow(g) {
  const isFolded = ui.folded.includes(g.path);
  const holdsSelected = isFolded && trackers[selected] && G.isInside(G.clean(trackers[selected].group), g.path);
  return h('li', { class: 'group', ...dropTarget(g.path) },
    h('div', {
      class: 'ghead', draggable: 'true', 'data-group': g.path,
      ondragstart: (e) => { e.stopPropagation(); startDrag(e, { group: g.path }); },
      ondragend: endDrag,
    },
    h('button', {
      class: 'gname' + (holdsSelected ? ' has-selected' : ''), 'aria-expanded': String(!isFolded),
      onclick: () => { setFolded(g.path, !isFolded); renderSide(); },
    }, h('span', { class: 'chev', 'aria-hidden': 'true' }, isFolded ? '▸' : '▾'), h('span', { class: 'gtext' }, g.name), h('span', { class: 'chip' }, g.count)),
    h('button', { class: 'gbtn', title: 'New subgroup', 'aria-label': `New subgroup in ${g.name}`, onclick: () => openGroup({ into: g.path }) }, '+'),
    h('button', { class: 'gbtn', title: 'Rename, move or delete', 'aria-label': `Edit group ${g.name}`, onclick: () => openGroup({ from: g.path }) }, '✎')),
    checkRow(g, isFolded),
    isFolded ? null : h('ul', null, ...g.groups.map(groupRow), ...g.items.map(itemRow),
      g.count || g.groups.length ? null : h('li', { class: 'gempty' }, 'Empty. Drag an item here.')));
}

// ---------- find sold listings for a whole group ----------
const itemsIn = (g) => [...g.groups.flatMap(itemsIn), ...g.items];
const isChecking = () => !!run && (run.state === 'going' || run.state === 'stuck');

function checkText() {
  const total = run.items.length;
  if (run.state === 'going') return `Checking ${run.at + 1} of ${total}: ${run.items[run.at].name}`;
  if (run.state === 'stuck') return `Waiting on ${run.items[run.at].name}. Look at the eBay tab: it may need you.`;
  if (run.state === 'stopped') return `Stopped. ${run.at} of ${total} checked.`;
  if (run.empty.length === total) return 'Nothing found for any item. eBay may have changed its page layout.';
  return [`${total - run.failed.length} of ${total} checked.`,
    run.empty.length && `Nothing sold: ${run.empty.join(', ')}.`,
    run.failed.length && `Could not save: ${run.failed.join(', ')}.`,
    run.more.length && `More pages to open yourself: ${run.more.join(', ')}.`].filter(Boolean).join(' ');
}

function checkRow(g, isFolded) {
  const mine = !!run && run.path === g.path;
  if (!hasChrome || !g.count || (isFolded && !(mine && isChecking()))) return null;
  const items = itemsIn(g).map((t) => ({ id: t.id, name: t.name, url: searchUrl(t) }));
  return h('div', { class: 'gcheck' },
    mine && isChecking()
      ? h('button', { class: 'btn', onclick: () => chrome.runtime.sendMessage({ type: 'stopRun' }) }, 'Stop')
      : h('button', { class: 'btn', disabled: isChecking(), onclick: () => chrome.runtime.sendMessage({ type: 'startRun', path: g.path, items }) }, `Find sold listings for all ${g.count}`),
    mine ? h('p', { role: 'status' }, checkText()) : null);
}
if (hasChrome) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'session' || !changes.run) return;
    run = changes.run.newValue || null;
    renderSide();
  });
}

function renderSide() {
  const top = G.tree(groups, trackers);
  document.getElementById('trackers').replaceChildren(...top.groups.map(groupRow), ...top.items.map(itemRow));
}

function setFolded(path, fold) {
  ui.folded = ui.folded.filter((p) => p !== path);
  if (fold) ui.folded.push(path);
  saveUi();
}

// ---------- groups ----------
async function saveGroups(next) {
  ({ groups, trackers } = next);
  await store.set({ groups, trackers });
  if (!hasChrome) load();
}

const moveItem = (id, path) => saveGroups({ groups: G.all([...groups, path], trackers), trackers: { ...trackers, [id]: { ...trackers[id], group: path } } });

// Drag an item or a group onto a group; onto the empty part of the list means out of every group.
let dragged = null;
function startDrag(e, what) {
  dragged = what;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', what.group || trackers[what.item].name);
  document.getElementById('trackers').classList.add('dragging');
}
function endDrag() {
  dragged = null;
  document.getElementById('trackers').classList.remove('dragging');
  document.querySelectorAll('.drop').forEach((el) => el.classList.remove('drop'));
}
function canDrop(path) {
  if (!dragged) return false;
  if (dragged.item) return G.clean(trackers[dragged.item].group) !== path;
  return G.parent(dragged.group) !== path && !G.problem(groups, trackers, G.leaf(dragged.group), path, dragged.group);
}
async function dropInto(path) {
  const what = dragged;
  endDrag();
  if (path) setFolded(path, false);
  if (what.item) await moveItem(what.item, path);
  else await saveGroups(G.move(groups, trackers, what.group, G.join(path, G.leaf(what.group))));
}
const dropTarget = (path) => ({
  ondragover: (e) => { e.stopPropagation(); if (canDrop(path)) { e.preventDefault(); e.currentTarget.classList.add('drop'); } },
  ondragleave: (e) => e.currentTarget.classList.remove('drop'),
  ondrop: (e) => { e.stopPropagation(); if (canDrop(path)) { e.preventDefault(); dropInto(path); } },
});
for (const [on, fn] of Object.entries(dropTarget(''))) document.getElementById('trackers').addEventListener(on.slice(2), fn);

const NEW_GROUP = '/new';
const indented = (path) => '\u2003'.repeat(path.split('/').length - 1) + G.leaf(path);
function fillGroups(select, value, { none = 'No group', without, canAdd } = {}) {
  select.replaceChildren(
    h('option', { value: '' }, none),
    ...G.all(value ? [...groups, value] : groups, trackers).filter((p) => !without || !G.isInside(p, without)).map((p) => h('option', { value: p }, indented(p))),
    canAdd ? h('option', { value: NEW_GROUP }, '+ New group…') : '');
  select.value = value;
}

// A list of groups that can also make one. `onPick` gets the group's path.
function wireGroupPicker(select, current, onPick) {
  fillGroups(select, current, { canAdd: true });
  select.onchange = () => {
    if (select.value !== NEW_GROUP) { current = select.value; onPick(current); return; }
    select.value = current;
    openGroup({ into: current, onMade: (path) => { current = path; fillGroups(select, path, { canAdd: true }); onPick(path); } });
  };
  return select;
}

const groupDlg = document.getElementById('group-dlg');
const groupForm = document.getElementById('group-form');
const groupError = document.getElementById('group-error');
let groupEdit = {};

// One dialog to make a group (`into`: the group it starts in) or to rename, move or delete one (`from`).
function openGroup({ from = '', into = from ? G.parent(from) : '', onMade }) {
  groupEdit = { from, onMade };
  document.getElementById('group-title').textContent = from ? 'Edit group' : into ? 'New subgroup' : 'New group';
  document.getElementById('group-delete').hidden = !from;
  groupError.hidden = true;
  groupForm.elements.name.value = from ? G.leaf(from) : '';
  fillGroups(groupForm.elements.into, into, { none: 'Top level', without: from });
  groupDlg.showModal();
  groupForm.elements.name.select();
}

groupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const { from, onMade } = groupEdit;
  const name = groupForm.elements.name.value, into = groupForm.elements.into.value;
  const wrong = G.problem(groups, trackers, name, into, from);
  groupError.textContent = wrong || '';
  groupError.hidden = !wrong;
  if (wrong) return;
  const path = G.join(into, name);
  if (into) setFolded(into, false);
  if (from) ui.folded = ui.folded.map((p) => (G.isInside(p, from) ? path + p.slice(from.length) : p));
  saveUi();
  groupDlg.close();
  await saveGroups(from ? G.move(groups, trackers, from, path) : { groups: G.all([...groups, path], trackers), trackers });
  if (onMade) onMade(path);
});
document.getElementById('group-cancel').addEventListener('click', () => groupDlg.close());
document.getElementById('group-delete').addEventListener('click', async () => {
  const { from } = groupEdit;
  if (!confirm(`Delete the group “${G.leaf(from)}”? Everything in it is kept and moves one level up.`)) return;
  groupDlg.close();
  await saveGroups(G.remove(groups, trackers, from));
});
document.getElementById('new-group').addEventListener('click', () => openGroup({}));

// ---------- main ----------
function renderMain() {
  const main = document.getElementById('main');
  const t = trackers[selected];
  if (!t) {
    main.replaceChildren(h('div', { class: 'card empty' },
      h('h2', null, 'Track the sold price of an exact item'),
      h('ol', null,
        h('li', null, 'Click ', h('b', null, '+ Track a new item'), ' and set the rules, for example: model code ', h('b', null, 'HAC-001'), '.'),
        h('li', null, 'Click ', h('b', null, 'Find sold listings on eBay'), '. eBay opens with sold items, 240 per page.'),
        h('li', null, 'Each results page you open is saved automatically. Click eBay’s next-page button to save more.'),
        h('li', null, 'Come back here to see the chart, and check the ', h('b', null, 'Left out'), ' tab for anything the rules got wrong.')),
      h('p', { class: 'small' }, 'eBay only shows about the last 90 days of sold listings. Check again every month or so and the history builds up here.')));
    return;
  }

  const all = evaluate(t, listings);
  const included = all.filter((x) => x.d.included);
  const sales = salesInRange(all);
  const months = M.monthly(sales);

  const ruleChips = [];
  for (const c of M.list(t.exactCodes)) ruleChips.push(h('span', null, 'Exact code: ' + c));
  for (const c of M.list(t.requireAll)) ruleChips.push(h('span', null, 'Must have: ' + c));
  const ex = M.list(t.exclude);
  if (ex.length) ruleChips.push(h('span', { title: ex.join(', ') }, `${ex.length} excluded words`));
  ruleChips.push(h('span', null, (t.conditions || []).map((c) => M.CONDITION_LABELS[c]).join(', ') || 'No conditions'));
  if (t.minPrice || t.maxPrice) ruleChips.push(h('span', null, `${t.minPrice ? gbp(+t.minPrice) : '£0'} – ${t.maxPrice ? gbp(+t.maxPrice) : 'any'}`));
  if (t.includePostage) ruleChips.push(h('span', null, 'Price includes postage'));
  if (t.excludeBestOffer) ruleChips.push(h('span', null, 'No best-offer sales'));

  const latest = months[months.length - 1];
  const prices = sales.map((s) => s.price);
  const avg = average(prices);
  const bestOfferIn = included.filter((x) => x.l.bestOffer).length;

  main.replaceChildren(
    h('div', { class: 'head' },
      h('h2', null, t.name),
      h('div', { class: 'alert-bar' }, alertPriceBox(t),
        h('label', { class: 'alert-toggle' }, alertSwitch(t), alertsOn(t) ? 'Alerts on' : hasAlertPrice(t) ? 'Alerts off' : 'Enter a price to turn on'),
        h('label', { class: 'group-pick' }, 'Group', wireGroupPicker(h('select'), G.clean(t.group), (path) => moveItem(t.id, path)))),
      h('div', { class: 'btns' },
        h('button', { class: 'btn primary', onclick: () => store.openSearch(t) }, 'Find sold listings on eBay'),
        h('button', { class: 'btn', onclick: () => openEditor(t) }, 'Edit rules'),
        h('button', { class: 'btn', onclick: () => exportCsv(t, included), disabled: !included.length }, 'Export CSV'),
        h('button', { class: 'btn danger', onclick: () => removeTracker(t) }, 'Delete'))),
    h('div', { class: 'rules' }, h('span', null, 'Search: “' + t.query + '”'), ...ruleChips),

    h('div', { class: 'note' },
      t.lastChecked ? `Last checked ${fmtDate(t.lastChecked.slice(0, 10))}. ` : 'Not checked yet. ',
      'eBay only shows about 90 days of sold listings, so check again at least once a month to build a longer history.',
      bestOfferIn ? ` ${bestOfferIn} included sale${bestOfferIn > 1 ? 's were' : ' was'} “best offer accepted”: the agreed price may be lower than shown. You can leave these out in Edit rules.` : ''),

    h('div', { class: 'tiles' },
      tile('Sales counted', sales.length.toLocaleString('en-GB'), `${all.length - included.length} left out by the rules`),
      tile('Average sold price', avg == null ? '—' : gbp0(avg), ui.range === 'all' ? 'All saved sales' : `Last ${ui.range} months`),
      tile('Median sold price', prices.length ? gbp0(M.median(prices)) : '—', prices.length ? `${gbp0(Math.min(...prices))} – ${gbp0(Math.max(...prices))}` : ''),
      tile('Latest month average', latest ? gbp0(latest.avg) : '—', latest ? `${fmtMonth(latest.month)} · ${latest.count} sale${latest.count > 1 ? 's' : ''}` : '')),

    h('div', { class: 'card' },
      h('div', { class: 'chart-top' },
        h('h3', { style: 'margin:0' }, 'Sold prices over time'),
        h('div', { class: 'legend' },
          h('span', null, h('i', { class: 'dot' }), 'Each sale'),
          h('span', null, h('i', { class: 'line' }), 'Monthly average')),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Time range' },
          ...[['3', '3 months'], ['6', '6 months'], ['12', '12 months'], ['all', 'All']].map(([v, label]) =>
            h('button', { 'aria-pressed': String(ui.range === v), onclick: () => { ui.range = v; saveUi(); render(); } }, label)))),
      sales.length ? chart(sales, months) : h('p', { class: 'muted' }, all.length
        ? 'No included sales in this time range.'
        : 'No sold listings saved yet. Click “Find sold listings on eBay”.')),

    months.length ? h('div', { class: 'card' },
      h('h3', null, 'Monthly averages'),
      h('div', { class: 'scroll' }, h('table', null,
        h('thead', null, h('tr', null, ...['Month', 'Sales', 'Average', 'Median', 'Lowest', 'Highest'].map((x) => h('th', null, x)))),
        h('tbody', null, ...[...months].reverse().map((m) => h('tr', null,
          h('td', null, fmtMonth(m.month)), h('td', null, m.count), h('td', null, gbp(m.avg, 2)),
          h('td', null, gbp(m.median, 2)), h('td', null, gbp(m.min, 2)), h('td', null, gbp(m.max, 2)))))))) : null,

    reviewList(t, all),
  );
}

function tile(k, v, s) {
  return h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 's' }, s));
}

// ---------- chart ----------
function niceTicks(lo, hi, n = 5) {
  if (lo === hi) { lo = Math.max(0, lo - 10); hi += 10; }
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
  const out = [];
  for (let v = a; v <= b + step / 2; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

function chart(sales, months) {
  const wrap = h('div', { class: 'chart' });
  const main = document.getElementById('main'), cs = getComputedStyle(main);
  const avail = (main.clientWidth || 934) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 34; // card padding + border
  const W = Math.max(300, Math.min(1040, avail)), H = W < 600 ? 260 : 320;
  const m = { l: 48, r: W < 600 ? 66 : 84, t: 12, b: 30 };
  const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Scatter of ${sales.length} sold prices with a monthly average line. The table below lists the monthly figures.` });

  const first = months[0].month, last = months[months.length - 1].month;
  const x0 = ts(first + '-01');
  const endD = new Date(ts(last + '-01')); endD.setUTCMonth(endD.getUTCMonth() + 1);
  const x1 = endD.getTime();
  const allY = sales.map((s) => s.price);
  const yt = niceTicks(Math.min(...allY), Math.max(...allY));
  const y0 = yt[0], y1 = yt[yt.length - 1];
  const X = (t) => m.l + ((t - x0) / (x1 - x0)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);

  const grid = S('g', { class: 'grid' });
  for (const v of yt) {
    grid.append(S('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }));
    const tx = S('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }); tx.textContent = gbp(v, 0); grid.append(tx);
  }
  // Month ticks along the bottom; thin out labels when there are many months.
  const monthStarts = [];
  for (let d = new Date(x0); d.getTime() < x1; d.setUTCMonth(d.getUTCMonth() + 1)) monthStarts.push(new Date(d));
  const every = Math.ceil(monthStarts.length / Math.max(3, Math.floor(W / 90)));
  monthStarts.forEach((d, i) => {
    const x = X(d.getTime());
    grid.append(S('line', { x1: x, x2: x, y1: H - m.b, y2: H - m.b + 5 }));
    if (i % every) return;
    const tx = S('text', { x: x + 4, y: H - m.b + 18 });
    tx.textContent = MONTHS[d.getUTCMonth()] + (i === 0 || d.getUTCMonth() === 0 ? ' ' + d.getUTCFullYear() : '');
    grid.append(tx);
  });
  grid.append(S('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, style: 'stroke:var(--muted)' }));
  svg.append(grid);

  // Each sale; spread same-day sales slightly so they don't hide each other.
  const dayCount = {};
  const pts = sales.map((s) => {
    const k = s.soldDate; const n = (dayCount[k] = (dayCount[k] || 0) + 1) - 1;
    const jitter = ((n % 5) - 2) * 1.2;
    const p = { kind: 'sale', s, x: X(ts(s.soldDate) + 43200000) + jitter, y: Y(s.price) };
    p.el = S('circle', { class: 'sale', cx: p.x, cy: p.y, r: 4 });
    return p;
  });
  const dots = S('g'); pts.forEach((p) => dots.append(p.el)); svg.append(dots);

  // Monthly average line, at the middle of each month.
  const avgPts = months.map((mo) => {
    const mid = ts(mo.month + '-01') + 14.5 * 86400000;
    return { kind: 'avg', mo, x: X(mid), y: Y(mo.avg) };
  });
  if (avgPts.length > 1) svg.append(S('path', { class: 'avgline', d: avgPts.map((p, i) => (i ? 'L' : 'M') + p.x + ',' + p.y).join('') }));
  for (const p of avgPts) { p.el = S('circle', { class: 'avgpt', cx: p.x, cy: p.y, r: 5 }); svg.append(p.el); }
  const lastAvg = avgPts[avgPts.length - 1];
  const lab = S('text', { class: 'lbl', x: lastAvg.x + 10, y: lastAvg.y + 4 }); lab.textContent = gbp0(lastAvg.mo.avg) + ' avg';
  svg.append(lab);

  // Hover: nearest average point, else nearest sale.
  const tip = document.getElementById('tip');
  let hot = null;
  const clear = () => { if (hot) hot.el.classList.remove('hot'); hot = null; tip.hidden = true; };
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect(), k = W / r.width;
    const px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k;
    const near = (list, max) => {
      let best = null, bd = max;
      for (const p of list) { const d = Math.hypot(p.x - px, p.y - py); if (d < bd) { bd = d; best = p; } }
      return best;
    };
    const p = near(avgPts, 22) || near(pts, 14);
    if (p === hot) return positionTip(e);
    clear();
    if (!p) return;
    hot = p; p.el.classList.add('hot');
    if (p.kind === 'avg') {
      tip.replaceChildren(h('strong', null, gbp(p.mo.avg, 2)),
        h('div', null, h('i', { class: 'k', style: 'background:var(--series-2)' }), `Average, ${fmtMonth(p.mo.month)}`),
        h('div', { class: 'muted' }, `${p.mo.count} sale${p.mo.count > 1 ? 's' : ''} · ${gbp0(p.mo.min)} – ${gbp0(p.mo.max)}`));
    } else {
      const s = p.s;
      tip.replaceChildren(h('strong', null, gbp(s.price, 2)),
        h('div', null, s.title),
        h('div', { class: 'muted' }, `${fmtDate(s.soldDate)} · ${M.CONDITION_LABELS[s.condition] || s.condition}${s.bestOffer ? ' · best offer' : ''}`),
        h('div', { class: 'muted' }, 'Click to open on eBay'));
    }
    tip.hidden = false; positionTip(e);
  });
  svg.addEventListener('pointerleave', clear);
  svg.addEventListener('click', () => { if (hot && hot.kind === 'sale') window.open(hot.s.url, '_blank', 'noopener'); });
  svg.style.cursor = 'crosshair';

  function positionTip(e) {
    const w = tip.offsetWidth, ht = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + ht > innerHeight - 8) y = e.clientY - ht - 14;
    tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
  }

  wrap.append(svg);
  return wrap;
}

// ---------- review list ----------
function reviewList(t, all) {
  const counts = { in: 0, out: 0, all: all.length };
  for (const x of all) counts[x.d.included ? 'in' : 'out']++;
  const q = ui.q.toLowerCase();
  const rows = all
    .filter((x) => ui.tab === 'all' || (ui.tab === 'in') === x.d.included)
    .filter((x) => !q || x.l.title.toLowerCase().includes(q))
    .sort((a, b) => (b.l.soldDate || '').localeCompare(a.l.soldDate || ''));

  const codeRe = M.list(t.exactCodes).map(M.codePattern).filter(Boolean);
  const hl = codeRe.length ? new RegExp(`(${codeRe.join('|')})`, 'gi') : null;
  const titleNodes = (title) => {
    if (!hl) return [title];
    return title.split(hl).map((part, i) => (i % 2 ? h('mark', null, part) : part));
  };

  const setOverride = async (id, v) => {
    const next = { ...trackers[t.id], overrides: { ...(t.overrides || {}) } };
    if (v) next.overrides[id] = v; else delete next.overrides[id];
    trackers[t.id] = next;
    await store.set({ trackers });
  };

  const search = h('input', { type: 'search', placeholder: 'Search titles', value: ui.q, 'aria-label': 'Search titles' });
  search.addEventListener('input', () => {
    ui.q = search.value; ui.limit = 100;
    const pos = search.selectionStart;
    renderMain();
    const s2 = document.querySelector('.tabs input'); s2.focus(); s2.setSelectionRange(pos, pos);
  });

  const tab = (key, label) => h('button', {
    class: 'btn small' + (ui.tab === key ? ' on' : ''), 'aria-pressed': String(ui.tab === key),
    onclick: () => { ui.tab = key; ui.limit = 100; saveUi(); renderMain(); },
  }, `${label} (${counts[key]})`);

  const shown = rows.slice(0, ui.limit);
  return h('div', { class: 'card' },
    h('h3', null, 'Saved listings'),
    h('p', { class: 'small', style: 'margin-top:-4px' }, 'Check “Left out” for anything the rules got wrong, and include or exclude it yourself. Your choice is kept even if you change the rules.'),
    h('div', { class: 'tabs' }, tab('in', 'Counted'), tab('out', 'Left out'), tab('all', 'All'), search),
    shown.length ? h('ul', { class: 'rows' }, ...shown.map(({ l, d }) => {
      const usable = l.soldDate && l.price != null && l.currencyOk && !l.priceIsRange;
      const why = d.override === 'in' ? '✓ Included by you'
        : d.override === 'out' ? '✗ Left out by you' + (d.reasons.length ? '' : ' (matches the rules)')
        : d.included ? '✓ Matches every rule' : '✗ ' + d.reasons.join(' · ');
      return h('li', null,
        l.image ? h('img', { src: l.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('img', { alt: '' }),
        h('div', null,
          h('a', { class: 't', href: l.url, target: '_blank', rel: 'noopener' }, ...titleNodes(l.title)),
          h('div', { class: 'meta' },
            [l.soldDate ? 'Sold ' + fmtDate(l.soldDate) : 'No sold date', M.CONDITION_LABELS[l.condition] || l.condition,
              l.postage == null ? null : l.postage === 0 ? 'Free postage' : gbp(l.postage) + ' postage'].filter(Boolean).join(' · '),
            l.bestOffer ? [' ', h('span', { class: 'chip' }, 'Best offer accepted')] : null),
          h('div', { class: 'why' + (d.included ? ' in' : '') }, why)),
        h('div', { class: 'right' },
          h('span', { class: 'price' }, l.priceIsRange ? 'Range' : gbp(l.price, 2)),
          usable ? (d.included
            ? h('button', { class: 'btn small', onclick: () => setOverride(l.id, d.override === 'in' ? null : 'out') }, d.override === 'in' ? 'Undo' : 'Leave out')
            : h('button', { class: 'btn small', onclick: () => setOverride(l.id, d.override === 'out' ? null : 'in') }, d.override === 'out' ? 'Undo' : 'Include')) : null));
    })) : h('p', { class: 'muted' }, 'Nothing here.'),
    rows.length > ui.limit ? h('button', { class: 'btn more', onclick: () => { ui.limit += 200; renderMain(); } }, `Show more (${rows.length - ui.limit} left)`) : null);
}

// ---------- editor ----------
const dlg = document.getElementById('editor');
const form = document.getElementById('form');
let editing = null;

function readForm() {
  const f = form.elements;
  return {
    name: f.name.value.trim(), query: f.query.value.trim(),
    exactCodes: f.exactCodes.value, requireAll: f.requireAll.value, requireAny: f.requireAny.value, exclude: f.exclude.value,
    conditions: [...form.querySelectorAll('[name=cond]:checked')].map((x) => x.value),
    minPrice: f.minPrice.value, maxPrice: f.maxPrice.value,
    includePostage: f.includePostage.checked, excludeBestOffer: f.excludeBestOffer.checked,
    categoryId: f.categoryId.value.replace(/\D/g, ''), group: f.group.value,
  };
}

function openEditor(t) {
  editing = t ? t.id : null;
  document.getElementById('ed-title').textContent = t ? 'Edit rules' : 'Track an item';
  const v = t || { name: '', query: '', exactCodes: '', requireAll: '', exclude: DEFAULT_EXCLUDE, conditions: ['new', 'used', 'refurbished', 'unknown'], minPrice: '', maxPrice: '', includePostage: false, excludeBestOffer: false, categoryId: '' };
  const f = form.elements;
  for (const k of ['name', 'query', 'exactCodes', 'requireAll', 'requireAny', 'exclude', 'minPrice', 'maxPrice', 'categoryId']) f[k].value = v[k] || '';
  const here = trackers[selected]; // a new item starts in the group of the one on screen
  wireGroupPicker(f.group, G.clean(t ? t.group : here && here.group), () => {});
  f.includePostage.checked = !!v.includePostage;
  f.excludeBestOffer.checked = !!v.excludeBestOffer;
  form.querySelectorAll('[name=cond]').forEach((c) => { c.checked = (v.conditions || []).includes(c.value); });
  preview();
  dlg.returnValue = '';
  dlg.showModal();
}

function preview() {
  const p = document.getElementById('ed-preview');
  if (!editing) { p.textContent = 'After saving, click “Find sold listings on eBay” to start collecting sold listings.'; return; }
  const t = { ...trackers[editing], ...readForm() };
  const all = evaluate(t, listings);
  const n = all.filter((x) => x.d.included).length;
  p.textContent = `With these rules: ${n} of ${all.length} saved listings counted, ${all.length - n} left out.`;
}
form.addEventListener('input', preview);

dlg.addEventListener('close', async () => {
  if (dlg.returnValue !== 'save') return;
  const v = readForm();
  if (editing) {
    trackers[editing] = { ...trackers[editing], ...v };
  } else {
    const id = newId();
    trackers[id] = { id, overrides: {}, created: new Date().toISOString(), ...v };
    selected = id; saveUi();
  }
  groups = G.all(groups, trackers);
  await store.set({ groups, trackers });
  if (!hasChrome) load();
});

document.getElementById('new').addEventListener('click', () => openEditor(null));

async function removeTracker(t) {
  if (!confirm(`Delete “${t.name}” and its ${Object.keys(listings).length} saved listings? This can’t be undone.`)) return;
  delete trackers[t.id];
  await store.remove('L:' + t.id);
  await store.set({ trackers });
  selected = null;
  if (!hasChrome) load();
}

function exportCsv(t, included) {
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const lines = [['Sold date', 'Price', 'Postage', 'Condition', 'Best offer', 'Title', 'URL'].join(',')];
  for (const { l, d } of [...included].sort((a, b) => a.l.soldDate.localeCompare(b.l.soldDate))) {
    lines.push([l.soldDate, d.price.toFixed(2), l.postage ?? '', M.CONDITION_LABELS[l.condition] || l.condition, l.bestOffer ? 'yes' : '', q(l.title), l.url].join(','));
  }
  const a = h('a', { href: URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })), download: `${t.name.replace(/[^\w-]+/g, '_')}_sold.csv` });
  a.click();
}

store.onChange(() => load());
// Redraw the chart when the page width really changes (window resize, phone rotation).
let lastW = 0, rz;
new ResizeObserver(([e]) => {
  const w = Math.round(e.contentRect.width);
  if (Math.abs(w - lastW) < 8) return;
  lastW = w; clearTimeout(rz); rz = setTimeout(renderMain, 100);
}).observe(document.getElementById('main'));
load();

// ---------- demo storage for previewing the page outside Chrome ----------
function devStore() {
  const KEY = 'spt-dev';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); } };
  const write = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} };
  function seed() {
    const id = 'demo';
    const t = { id, name: 'Nintendo Switch HAC-001 (original)', query: 'nintendo switch hac-001', exactCodes: 'HAC-001', requireAll: 'switch', exclude: DEFAULT_EXCLUDE + ', lite, oled', conditions: ['new', 'used', 'refurbished', 'unknown'], minPrice: '40', maxPrice: '', includePostage: false, overrides: {}, lastChecked: new Date().toISOString() };
    let r = 7;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    const L = {};
    const titles = [
      ['Nintendo Switch HAC-001 Console Grey Joy-Con Boxed', 0], ['Nintendo Switch Console HAC-001 Neon Red/Blue', 0],
      ['Nintendo Switch HAC 001 2017 Grey with dock', 0], ['nintendo switch hac001 console only', -15],
      ['Nintendo Switch HAC-001(-01) Neon Improved Battery', 40], ['Nintendo Switch HAC-001-01 Grey', 40],
      ['Nintendo Switch Lite HDH-001 Turquoise', -45], ['Nintendo Switch HAC-001 BOX ONLY', -125],
      ['Nintendo Switch Console Grey', 10], ['Nintendo Switch HAC-001 faulty for parts', -70],
    ];
    const now = Date.now();
    for (let i = 0; i < 260; i++) {
      const daysAgo = Math.floor(rnd() * 300);
      const [title, off] = titles[Math.floor(rnd() * titles.length)];
      const trend = 118 + (daysAgo / 300) * 30;
      const price = Math.max(5, Math.round((trend + off + (rnd() - 0.5) * 50) * 100) / 100);
      const lid = String(356000000000 + i);
      L[lid] = { id: lid, title, price, currencyOk: true, priceIsRange: false, postage: rnd() < 0.4 ? 0 : 7.99,
        soldDate: new Date(now - daysAgo * 86400000).toISOString().slice(0, 10), condition: /parts/.test(title) ? 'parts' : rnd() < 0.85 ? 'used' : 'new',
        bestOffer: rnd() < 0.15, url: 'https://www.ebay.co.uk/itm/' + lid, image: '' };
    }
    const o = { trackers: { [id]: t }, ['L:' + id]: L };
    write(o);
    return o;
  }
  const listeners = [];
  return {
    get: async (k) => { const o = read(); return k == null ? o : Object.fromEntries([].concat(k).filter((x) => x in o).map((x) => [x, o[x]])); },
    set: async (v) => { write({ ...read(), ...v }); listeners.forEach((f) => f()); },
    remove: async (k) => { const o = read(); delete o[k]; write(o); },
    onChange: (fn) => listeners.push(fn),
    openSearch: (t) => window.open(searchUrl(t), '_blank', 'noopener'),
  };
}


// ---------- deal alerts (sync profiles + averages to the Cloudflare Worker) ----------
const alertsDlg = document.getElementById('alerts-dlg');
const alertsForm = document.getElementById('alerts-form');
const alertsStatus = document.getElementById('alerts-status');

const profilesForWorker = () => SPT_sync.buildProfiles(trackers, async (id) => (await store.get('L:' + id))['L:' + id] || {});

document.getElementById('alerts').addEventListener('click', async () => {
  const c = (await store.get('alertsConfig')).alertsConfig || {};
  alertsForm.elements.url.value = c.url || '';
  alertsForm.elements.token.value = c.token || '';
  alertsForm.elements.auctionMins.value = c.auctionMins || 20;
  alertsStatus.textContent = '';
  alertsDlg.showModal();
});

document.getElementById('alerts-sync').addEventListener('click', async () => {
  const url = alertsForm.elements.url.value.trim().replace(/\/$/, '');
  const token = alertsForm.elements.token.value.trim();
  const auctionMins = Math.max(1, +alertsForm.elements.auctionMins.value || 20);
  if (!url || !token) { alertsStatus.textContent = 'Fill in both fields.'; return; }
  if (!Object.keys(trackers).length) { alertsStatus.textContent = 'No items here yet. Use “Restore items from Worker” first, so an empty list does not replace the Worker’s.'; return; }
  alertsStatus.textContent = 'Syncing…';
  try {
    const profiles = await profilesForWorker();
    await SPT_sync.pushProfiles({ url, token, auctionMins }, profiles);
    await store.set({ alertsConfig: { url, token, auctionMins } });
    const live = profiles.filter((p) => p.enabled);
    alertsStatus.textContent = `Synced ${profiles.length} item(s). ${live.length} have alerts on.`;
  } catch (e) {
    alertsStatus.textContent = 'Could not sync: ' + e.message;
  }
});

document.getElementById('alerts-restore').addEventListener('click', async () => {
  const url = alertsForm.elements.url.value.trim().replace(/\/$/, '');
  const token = alertsForm.elements.token.value.trim();
  if (!url || !token) { alertsStatus.textContent = 'Fill in both fields.'; return; }
  alertsStatus.textContent = 'Restoring…';
  try {
    const profiles = await SPT_sync.readProfiles({ url, token });
    if (profiles.length) selected = SPT_sync.mergeProfiles(trackers, profiles, newId);
    await store.set({ trackers, alertsConfig: { url, token, auctionMins: +alertsForm.elements.auctionMins.value || 20 } });
    saveUi();
    if (!hasChrome) load();
    alertsStatus.textContent = `Restored ${profiles.length} item(s). Sold listings are collected on this machine from eBay pages.`;
  } catch (e) {
    alertsStatus.textContent = 'Could not restore: ' + e.message;
  }
});

// ---------- import a profile written as JSON (see AGENTS.md) ----------
const importFile = document.getElementById('import-file');
document.getElementById('import').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  try {
    const data = JSON.parse(await importFile.files[0].text());
    selected = SPT_sync.mergeProfiles(trackers, Array.isArray(data) ? data : [data], newId);
    saveUi();
    await store.set({ trackers });
    if (!hasChrome) load();
  } catch (e) {
    alert('Could not import: ' + e.message);
  }
  importFile.value = '';
});

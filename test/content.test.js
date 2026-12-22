// Runs content.js on a fake eBay sold-results page with a fake chrome API.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const card = (id, title, price, date) => `
  <li class="s-card" data-listingid="${id}">
    <div class="s-card__caption"><span>Sold  ${date}</span></div>
    <a href="https://www.ebay.co.uk/itm/${id}"><div class="s-card__title"><span>${title}</span></div></a>
    <div class="s-card__subtitle"><span>Pre-owned</span></div>
    <span class="s-card__price">${price}</span>
  </li>`;

function run(url, { trackers, linked = null, page }) {
  const dom = new JSDOM(page || `<body><input id="gh-ac" value=""><ul>
    ${card('356000000001', 'Nintendo Switch HAC-001 Grey', '£120.00', '12 Nov 2026')}
    ${card('356000000002', 'Nintendo Switch HAC-001(-01) Neon', '£160.00', '10 Nov 2026')}
    ${card('356000000003', 'Joy-Con bundle', '£10.00 to £20.00', '9 Nov 2026')}
  </ul></body>`, { url, runScripts: 'outside-only' });
  const sent = [];
  dom.window.chrome = {
    storage: { local: { get: async () => ({ trackers }) } },
    runtime: {
      sendMessage: async (m) => {
        sent.push(m);
        if (m.type === 'whichTracker') return { trackerId: linked };
        if (m.type === 'save') return { ok: true, added: m.listings.length, updated: 0, total: m.listings.length, name: trackers[m.trackerId].name };
        return { ok: true };
      },
    },
  };
  dom.window.eval(fs.readFileSync(path.join(root, 'lib/parse.js'), 'utf8'));
  dom.window.eval(fs.readFileSync(path.join(root, 'content.js'), 'utf8'));
  return { dom, sent };
}
const tick = () => new Promise((r) => setTimeout(r, 30));
const T = { t1: { id: 't1', name: 'Switch V1', query: 'nintendo switch hac-001' } };

test('auto-saves usable listings when the search matches a tracked item', async () => {
  const { dom, sent } = run('https://www.ebay.co.uk/sch/i.html?_nkw=Nintendo+Switch+HAC-001&LH_Sold=1', { trackers: T });
  await tick();
  const save = sent.find((m) => m.type === 'save');
  assert.ok(save, 'saved');
  assert.equal(save.trackerId, 't1');
  assert.deepEqual(save.listings.map((l) => l.id), ['356000000001', '356000000002']); // range price skipped
  const panel = dom.window.document.documentElement.lastChild.shadowRoot;
  assert.match(panel.getElementById('status').textContent, /Saved to “Switch V1”: 2 new/);
  assert.match(panel.getElementById('found').textContent, /2 sold listings.*1 skipped/);
});

test('auto-saves to the tracker that opened the tab even if the search words differ', async () => {
  const { sent } = run('https://www.ebay.co.uk/sch/i.html?_nkw=switch&LH_Sold=1', { trackers: T, linked: 't1' });
  await tick();
  assert.equal(sent.find((m) => m.type === 'save').trackerId, 't1');
});

test('the item list has a heading for each group', async () => {
  const trackers = { ...T, t2: { id: 't2', name: 'ROG', query: 'rog', group: 'Phones/Gaming' } };
  const { dom } = run('https://www.ebay.co.uk/sch/i.html?_nkw=xbox&LH_Sold=1', { trackers });
  await tick();
  const pick = dom.window.document.documentElement.lastChild.shadowRoot.getElementById('pick');
  assert.deepEqual([...pick.options].map((o) => o.value), ['', 't1', 't2']);
  assert.equal(pick.querySelector('optgroup').label, 'Phones › Gaming');
});

test('waits for a choice when nothing matches', async () => {
  const { sent } = run('https://www.ebay.co.uk/sch/i.html?_nkw=xbox&LH_Sold=1', { trackers: T });
  await tick();
  assert.ok(!sent.some((m) => m.type === 'save'));
});

test('does nothing on a normal (not sold) search', async () => {
  const { sent } = run('https://www.ebay.co.uk/sch/i.html?_nkw=nintendo+switch+hac-001', { trackers: T });
  await tick();
  assert.equal(sent.length, 0);
});

test('tells the group check how the page went', async () => {
  const url = 'https://www.ebay.co.uk/sch/i.html?_nkw=nintendo+switch+hac-001&LH_Sold=1';
  const resultOf = async (opts, wait) => {
    const { sent } = run(url, { trackers: T, linked: 't1', ...opts });
    await wait();
    return sent.find((m) => m.type === 'pageDone');
  };
  const waited = () => new Promise((r) => setTimeout(r, 11000)); // content.js waits up to 10 s for results
  const [saved, empty, blocked] = await Promise.all([
    resultOf({}, tick),
    resultOf({ page: '<body><input id="gh-ac"></body>' }, waited),
    resultOf({ page: '<body><h1>Pardon our interruption</h1></body>' }, waited),
  ]);
  assert.deepEqual([saved.result, empty.result, blocked.result], ['saved', 'empty', 'blocked']);
});

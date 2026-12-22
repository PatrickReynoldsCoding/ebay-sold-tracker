const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const day = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
const sale = (id, price, daysAgo) => ({ id, title: 'Widget', price, currencyOk: true, soldDate: day(daysAgo), condition: 'used', url: 'https://www.ebay.co.uk/itm/' + id });
const item = (id, name, lastChecked) => ({ id, name, query: 'widget', requireAll: 'widget', lastChecked });

// Opens the real dashboard page in its plain-file mode, which keeps its data in localStorage.
async function openDashboard(data) {
  const dom = await JSDOM.fromFile(path.join(__dirname, '../dashboard.html'), {
    runScripts: 'dangerously', resources: 'usable',
    beforeParse(w) {
      w.ResizeObserver = class { observe() {} };
      const saved = { 'spt-dev': JSON.stringify(data) };
      Object.defineProperty(w, 'localStorage', { value: { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } } });
    },
  });
  await new Promise((done) => dom.window.addEventListener('load', () => setTimeout(done, 50)));
  return dom.window.document;
}
const sidebar = (doc) => [...doc.querySelectorAll('#trackers .sub')].map((el) => el.textContent);

test('each sidebar item shows its average and median, for the chosen time range', async () => {
  const doc = await openDashboard({
    trackers: { a: item('a', 'A', day(0)), b: item('b', 'B', day(0)), c: item('c', 'C', day(0)), d: item('d', 'D') },
    'L:a': { 1: sale('1', 100, 5), 2: sale('2', 110, 6), 3: sale('3', 300, 200) },
    'L:b': { 4: sale('4', 50, 5), 5: { ...sale('5', 999, 5), title: 'Other thing' } },
  });
  assert.deepEqual(sidebar(doc), ['Avg £170 · Median £110', 'Avg £50 · Median £50', 'No sales', 'Not checked yet']);

  [...doc.querySelectorAll('.seg button')].find((b) => b.textContent === '3 months').click();
  assert.deepEqual(sidebar(doc), ['Avg £105 · Median £105', 'Avg £50 · Median £50', 'No sales', 'Not checked yet']);
  doc.defaultView.close();
});

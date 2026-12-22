const test = require('node:test');
const assert = require('node:assert');
const { mergeProfiles, buildProfiles } = require('../lib/sync.js');
globalThis.SPT_match = require('../lib/match.js');

test('mergeProfiles adds a new profile with defaults and updates an existing one by name', () => {
  const trackers = {};
  let n = 0;
  const id = mergeProfiles(trackers, [{ name: 'Phone', query: 'phone', requireAll: 'x' }], () => 'id' + ++n);
  assert.equal(id, 'id1');
  assert.deepEqual(trackers.id1.conditions, ['new', 'used', 'refurbished', 'unknown']);
  trackers.id1.overrides = { a: 'in' };
  mergeProfiles(trackers, [{ name: 'Phone', query: 'phone', requireAll: 'y' }], () => 'id' + ++n);
  assert.equal(Object.keys(trackers).length, 1);
  assert.equal(trackers.id1.requireAll, 'y');
  assert.deepEqual(trackers.id1.overrides, { a: 'in' });
});

test('mergeProfiles rejects a profile without a name or query', () => {
  assert.throws(() => mergeProfiles({}, [{ name: 'x' }], () => 'a'), /name and a query/);
});

test('buildProfiles adds the average of counted sales and leaves out overrides', async () => {
  const t = { id: 't', name: 'P', query: 'p', overrides: {}, requireAll: 'phone', conditions: ['used'], minPrice: '', maxPrice: '' };
  const L = (id, price) => ({ id, title: 'A phone', price, currencyOk: true, priceIsRange: false, soldDate: new Date().toISOString().slice(0, 10), condition: 'used' });
  const [p] = await buildProfiles({ t }, async () => ({ 1: L('1', 100), 2: L('2', 200), 3: L('3', 300) }));
  assert.equal(p.average, 200);
  assert.equal(p.sales, 3);
  assert.ok(!('overrides' in p));
});

test('a group comes with a new profile, but an update never moves one the owner placed', () => {
  const trackers = {};
  mergeProfiles(trackers, [{ name: 'P', query: 'p', group: 'Phones/Gaming' }, { name: 'Q', query: 'q' }], () => 'id' + Object.keys(trackers).length);
  assert.equal(trackers.id0.group, 'Phones/Gaming');
  trackers.id0.group = '';
  mergeProfiles(trackers, [{ name: 'P', query: 'p', group: 'Phones' }, { name: 'Q', query: 'q', group: 'Phones' }], () => 'x');
  assert.equal(trackers.id0.group, '');
  assert.equal(trackers.id1.group, 'Phones');
});

test('an update from Claude never changes the owner\'s alert price or switch', () => {
  const trackers = {};
  mergeProfiles(trackers, [{ name: 'P', query: 'p', dealPrice: 0 }], () => 'a');
  trackers.a.dealPrice = 450; trackers.a.enabled = true;
  mergeProfiles(trackers, [{ name: 'P', query: 'p', requireAll: 'z', dealPrice: 0, enabled: false }], () => 'b');
  assert.equal(trackers.a.dealPrice, 450);
  assert.equal(trackers.a.enabled, true);
  assert.equal(trackers.a.requireAll, 'z');
});

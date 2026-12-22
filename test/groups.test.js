const test = require('node:test');
const assert = require('node:assert');
const G = require('../lib/groups.js');

const items = () => ({
  a: { id: 'a', name: 'ROG Phone 8', group: 'Phones/Gaming' },
  b: { id: 'b', name: 'Mudita Kompakt', group: 'Phones' },
  c: { id: 'c', name: 'Pen' },
});
const groupsOf = (trackers) => Object.fromEntries(Object.values(trackers).map((t) => [t.id, t.group || '']));

test('all lists saved groups, groups items are in, and the groups around them', () => {
  assert.deepEqual(G.all(['Tablets', 'Phones/E-ink'], items()), ['Phones', 'Phones/E-ink', 'Phones/Gaming', 'Tablets']);
  assert.deepEqual(G.all(undefined, {}), []);
});

test('tree nests subgroups, counts what is inside them, and leaves other items at the top', () => {
  const t = G.tree(['Tablets'], items());
  assert.deepEqual(t.groups.map((g) => [g.name, g.count]), [['Phones', 2], ['Tablets', 0]]);
  assert.deepEqual(t.groups[0].groups[0].items.map((x) => x.id), ['a']);
  assert.deepEqual(t.items.map((x) => x.id), ['c']);
});

test('renaming or moving a group takes its subgroups and items along', () => {
  const renamed = G.move(['Phones/E-ink'], items(), 'Phones', 'Handsets');
  assert.deepEqual(renamed.groups, ['Handsets', 'Handsets/E-ink', 'Handsets/Gaming']);
  assert.deepEqual(groupsOf(renamed.trackers), { a: 'Handsets/Gaming', b: 'Handsets', c: '' });
  const moved = G.move(['Tech'], items(), 'Phones', 'Tech/Phones');
  assert.equal(moved.trackers.a.group, 'Tech/Phones/Gaming');
});

test('a group whose name only starts the same is left alone', () => {
  const r = G.move(['Phones old'], items(), 'Phones', 'Handsets');
  assert.ok(r.groups.includes('Phones old'));
});

test('removing a group keeps its items and subgroups, one level up', () => {
  const r = G.remove([], items(), 'Phones');
  assert.deepEqual(r.groups, ['Gaming']);
  assert.deepEqual(groupsOf(r.trackers), { a: 'Gaming', b: '', c: '' });
  assert.equal(groupsOf(G.remove([], items(), 'Phones/Gaming').trackers).a, 'Phones');
});

test('moving the last item out keeps the group it was in', () => {
  const before = items();
  const saved = G.all([], before);
  assert.ok(G.all(saved, { ...before, a: { ...before.a, group: '' } }).includes('Phones/Gaming'));
});

test('problem refuses empty names, slashes, doubles and a group inside itself', () => {
  const p = (...a) => G.problem([], items(), ...a);
  assert.match(p(' ', ''), /name/);
  assert.match(p('AC/DC', ''), /cannot contain/);
  assert.match(p('phones', ''), /already/);
  assert.match(p('Phones', 'Phones/Gaming', 'Phones'), /inside itself/);
  assert.equal(p('Phones', '', 'Phones'), null);
  assert.equal(p('Phones', 'Phones/Gaming'), null);
});

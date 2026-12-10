const test = require('node:test');
const assert = require('node:assert');
const { autoMatch, decide, findCode, hasPhrase, monthly } = require('../lib/match.js');

const switchV1 = {
  exactCodes: 'HAC-001',
  requireAll: 'switch',
  exclude: 'lite, oled, box only, faulty, case',
  conditions: ['new', 'used', 'refurbished', 'unknown'],
  minPrice: '', maxPrice: '',
};
const L = (title, extra = {}) => ({
  id: String(Math.random()).slice(2, 14), title, price: 150, currencyOk: true,
  priceIsRange: false, soldDate: '2026-10-01', condition: 'used', ...extra,
});

test('accepts the original HAC-001 in its usual spellings', () => {
  for (const t of [
    'Nintendo Switch HAC-001 Console Grey Joy-Con',
    'Nintendo Switch Console HAC 001 2017 Neon',
    'nintendo switch hac001 boxed',
    'Nintendo Switch (HAC-001) original launch model',
    'Nintendo Switch HAC-001 - 2017 model',
    'Nintendo Switch HAC-001 (2017) Grey',
  ]) assert.ok(autoMatch(L(t), switchV1).auto, t);
});

test('rejects the HAC-001(-01) revision however it is written', () => {
  for (const t of [
    'Nintendo Switch HAC-001(-01) Neon Console',
    'Nintendo Switch HAC-001 (-01) improved battery',
    'Nintendo Switch HAC-001-01 Grey',
    'Nintendo Switch HAC-001 (01) V2',
    'Nintendo Switch HAC 001 ( -01 )',
  ]) {
    const r = autoMatch(L(t), switchV1);
    assert.ok(!r.auto, t);
    assert.match(r.reasons.join(), /Different version/, t);
  }
});

test('rejects titles that mention both versions', () => {
  const r = autoMatch(L('Nintendo Switch dock fits HAC-001 and HAC-001(-01)'), switchV1);
  assert.ok(!r.auto);
  assert.match(r.reasons.join(), /Mentions both/);
});

test('rejects when the model code is missing, other models, and excluded words', () => {
  assert.match(autoMatch(L('Nintendo Switch Console Grey'), switchV1).reasons.join(), /not in the title/);
  assert.ok(!autoMatch(L('Nintendo Switch Lite HAC-001 compatible case'), switchV1).auto);
  assert.ok(!autoMatch(L('Nintendo Switch HAC-001 BOX ONLY'), switchV1).auto);
  assert.ok(!autoMatch(L('Nintendo Switch HAC-001 faulty'), switchV1).auto);
});

test('whole-word matching: "case" does not match "showcase"', () => {
  assert.ok(!hasPhrase('Nintendo Switch showcase bundle', 'case'));
  assert.ok(hasPhrase('Nintendo Switch with Case', 'case'));
  assert.ok(hasPhrase('BOX-ONLY switch', 'box only'));
});

test('condition and price rules', () => {
  assert.ok(!autoMatch(L('Nintendo Switch HAC-001', { condition: 'parts' }), switchV1).auto);
  const t = { ...switchV1, minPrice: '60', maxPrice: '300' };
  assert.ok(!autoMatch(L('Nintendo Switch HAC-001', { price: 20 }), t).auto);
  assert.ok(!autoMatch(L('Nintendo Switch HAC-001', { price: 400 }), t).auto);
  assert.ok(autoMatch(L('Nintendo Switch HAC-001', { price: 120 }), t).auto);
});

test('manual choice overrides the rules but not missing data', () => {
  const l = L('Nintendo Switch Console Grey');
  assert.ok(decide(l, { ...switchV1, overrides: { [l.id]: 'in' } }).included);
  const noDate = L('Nintendo Switch HAC-001', { soldDate: null });
  assert.ok(!decide(noDate, { ...switchV1, overrides: { [noDate.id]: 'in' } }).included);
});

test('postage can be added to the price', () => {
  const l = L('Nintendo Switch HAC-001', { price: 100, postage: 8.5 });
  assert.equal(decide(l, { ...switchV1, includePostage: true }).price, 108.5);
  assert.equal(decide(l, switchV1).price, 100);
});

test('monthly averages', () => {
  const m = monthly([
    { soldDate: '2026-09-03', price: 100 }, { soldDate: '2026-09-20', price: 140 },
    { soldDate: '2026-10-01', price: 90 },
  ]);
  assert.deepEqual(m.map((x) => [x.month, x.count, x.avg]), [['2026-09', 2, 120], ['2026-10', 1, 90]]);
});

test('findCode on a plain title', () => {
  assert.deepEqual(findCode('HAC-001', 'HAC-001'), { clean: true, variant: null });
});

test('requireAny accepts any one spelling and rejects titles with none', () => {
  const phone = { requireAll: 'mudita', requireAny: 'kompakt, kompact, kompackt', exclude: 'spring', conditions: ['used'] };
  for (const t of ['Mudita Kompakt phone', 'Mudita Kompackt mobile', 'mudita KOMPACT e ink']) assert.ok(autoMatch(L(t), phone).auto, t);
  for (const t of ['Mudita Pure phone', 'Turbosmart Kompakt spring']) assert.ok(!autoMatch(L(t), phone).auto, t);
});

test('requireAny groups separated by ; must all match', () => {
  const t = { requireAny: '8 gen 2, 8 gen 3, sd8 gen2; 16gb, 16 gb, 24gb', conditions: ['used'] };
  assert.ok(autoMatch(L('Phone Snapdragon 8 Gen 3 24GB'), t).auto);
  assert.ok(autoMatch(L('Phone SD8+Gen2 16 GB'), t).auto);
  assert.ok(!autoMatch(L('Phone Snapdragon 8 Gen 3 12GB'), t).auto);
  assert.ok(!autoMatch(L('Phone 16GB Snapdragon 8 Gen 1'), t).auto);
});

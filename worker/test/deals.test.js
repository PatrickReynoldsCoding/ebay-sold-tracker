import test from 'node:test';
import assert from 'node:assert/strict';
import { findDeals } from '../src/deals.js';

const item = (id, title, price, ship = '0.00', cond = 3000) => ({ itemId: `v1|${id}|0`, title, price: { value: price, currency: 'GBP' }, shippingOptions: [{ shippingCost: { value: ship } }], conditionId: cond, itemWebUrl: 'https://www.ebay.co.uk/itm/' + id });
const profile = { id: 'p', name: 'Switch', average: 100, dealPct: 20, exactCodes: 'HAC-001', exclude: 'faulty', conditions: ['new', 'used', 'unknown'] };

test('keeps only exact, clean, cheap-enough listings (postage included)', () => {
  const d = findDeals(profile, [
    item(111111111111, 'Nintendo Switch HAC-001 console', '70.00', '5.00'),
    item(222222222222, 'Nintendo Switch HAC-001 console', '78.00', '5.00'), // 83 > 80
    item(333333333333, 'Nintendo Switch HAC-001(-01) console', '50.00'),
    item(444444444444, 'Nintendo Switch HAC-001 faulty', '40.00'),
  ]);
  assert.deepEqual(d.map((x) => x.id), ['111111111111']);
  assert.equal(d[0].price, 75);
  assert.equal(d[0].pctBelow, 25);
});

test('no average or no percentage means no deals', () => {
  assert.deepEqual(findDeals({ ...profile, average: null }, [item(111111111111, 'HAC-001', '1.00')]), []);
  assert.deepEqual(findDeals({ ...profile, dealPct: 0 }, [item(111111111111, 'HAC-001', '1.00')]), []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { findDeals, dealLimit } from '../src/deals.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const item = (id, title, price, o = {}) => ({ itemId: `v1|${id}|0`, title, price: { value: price, currency: 'GBP' }, shippingOptions: [{ shippingCost: { value: o.ship || '0.00' } }], conditionId: 3000, buyingOptions: o.opts || ['FIXED_PRICE'], itemEndDate: o.end, itemWebUrl: 'https://www.ebay.co.uk/itm/' + id });
const profile = { id: 'p', name: 'Switch', average: 100, dealPct: 20, exactCodes: 'HAC-001', exclude: 'faulty', conditions: ['new', 'used', 'unknown'] };
const run = (p, items) => findDeals(p, items, { auctionMins: 20, now: NOW });
const mins = (n) => new Date(NOW + n * 60000).toISOString();

test('buy it now: exact, clean, cheap enough (postage included)', () => {
  const { deals } = run(profile, [
    item(111111111111, 'Nintendo Switch HAC-001 console', '70.00', { ship: '5.00' }),
    item(222222222222, 'Nintendo Switch HAC-001 console', '78.00', { ship: '5.00' }),
    item(333333333333, 'Nintendo Switch HAC-001(-01) console', '50.00'),
    item(444444444444, 'Nintendo Switch HAC-001 faulty', '40.00'),
  ]);
  assert.deepEqual(deals.map((x) => x.id), ['111111111111']);
  assert.equal(deals[0].price, 75);
});

test('a £ price overrides the percentage', () => {
  assert.equal(dealLimit({ ...profile, dealPrice: 60 }), 60);
  assert.equal(dealLimit(profile), 80);
  assert.equal(dealLimit({ ...profile, dealPct: 0 }), null);
});

test('auctions only alert when ending within the window', () => {
  const { deals } = run(profile, [
    item(111111111111, 'Nintendo Switch HAC-001', '50.00', { opts: ['AUCTION'], end: mins(10) }),
    item(222222222222, 'Nintendo Switch HAC-001', '50.00', { opts: ['AUCTION'], end: mins(60) }),
    item(333333333333, 'Nintendo Switch HAC-001', '95.00', { opts: ['AUCTION'], end: mins(5) }),
  ]);
  assert.deepEqual(deals.map((x) => [x.id, x.kind, x.minsLeft]), [['111111111111', 'auction', 10]]);
});

test('best-offer listings above the limit but under average become offers', () => {
  const { deals, offers } = run(profile, [
    item(111111111111, 'Nintendo Switch HAC-001', '90.00', { opts: ['FIXED_PRICE', 'BEST_OFFER'], ship: '4.00' }),
    item(222222222222, 'Nintendo Switch HAC-001', '90.00'), // no best offer
    item(333333333333, 'Nintendo Switch HAC-001', '150.00', { opts: ['FIXED_PRICE', 'BEST_OFFER'] }), // over average
    item(444444444444, 'Nintendo Switch HAC-001', '70.00', { opts: ['FIXED_PRICE', 'BEST_OFFER'] }), // already a deal
  ]);
  assert.deepEqual(offers.map((x) => [x.id, x.offer]), [['111111111111', 76]]);
  assert.deepEqual(deals.map((x) => [x.id, x.bestOffer]), [['444444444444', true]]);
});

test('no limit means nothing', () => {
  const r = run({ ...profile, average: null, dealPct: 0 }, [item(111111111111, 'HAC-001', '1.00')]);
  assert.deepEqual(r, { deals: [], offers: [] });
});

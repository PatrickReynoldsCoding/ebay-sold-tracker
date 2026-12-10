const test = require('node:test');
const assert = require('node:assert');
const { decide } = require('../lib/match.js');
const profile = require('../profiles/mudita-kompakt.json');

const L = (title, price = 220) => ({ id: '1', title, price, currencyOk: true, priceIsRange: false, soldDate: '2026-11-01', condition: 'used' });
const kept = (t, p) => decide(L(t, p), profile).included;

test('mudita-kompakt keeps real phone listings, including typos', () => {
  for (const t of [
    'Mudita Kompakt minimalist mobile phone',
    'Mudita Kompakt E-Ink Pebble Gray 32GB Global Unlocked 100% Battery Boxed',
    'Mudita Kompackt mobile phone (unlocked to all networks) new condition',
    'Mudita Kompakt | Minimalist Phone | E-Ink | Pebble Gray - NEW',
  ]) assert.ok(kept(t), t);
});

test('mudita-kompakt drops springs, other brands, other Mudita products and accessories', () => {
  for (const t of [
    'Turbosmart Kompact Dual Port BOV Dump Valve Ford Fiesta ST180',
    'Kompakt lowering springs 30mm Ford Focus',
    'Ford Focus St225 Kompact Turbosmart Uprated Recirculating Valve',
    'BNIB Kompact9 Fully Retractable Dog Ball Thrower',
    'Mudita Pure minimalist phone',
    'Mudita Kompakt phone case cover silicone',
    'Mudita Kompakt screen protector tempered glass',
    'Mudita Kompakt faulty for parts',
    'BOOX Palma 2 128GB E-Ink Android Reader',
  ]) assert.ok(!kept(t, t.includes('case') || t.includes('protector') ? 12 : 220), t);
});

test('mudita-kompakt drops prices that are clearly not a phone', () => {
  assert.ok(!kept('Mudita Kompakt minimalist phone', 15));
});

// Tests a profile JSON against what eBay really returns, so a profile can be tuned before it is imported.
//   node scripts/check-profile.mjs profiles/mudita-kompakt.json [--sold sold-titles.txt]
// Live search uses the eBay Browse API (keys in ~/.config/ebay-sold-tracker/credentials.env).
// --sold takes a text file with one "£price | title" per line (copied from a sold search) to test sold-page junk.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../lib/match.js');

const [file, flag, soldFile] = process.argv.slice(2);
if (!file) { console.error('usage: node scripts/check-profile.mjs <profile.json> [--sold titles.txt]'); process.exit(1); }
const profile = JSON.parse(readFileSync(file, 'utf8'));
const creds = Object.fromEntries(readFileSync(homedir() + '/.config/ebay-sold-tracker/credentials.env', 'utf8')
  .split('\n').filter((l) => /^\w+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));

const CONDITION = { 1000: 'new', 1500: 'new', 1750: 'new', 2000: 'refurbished', 2010: 'refurbished', 2020: 'refurbished', 2030: 'refurbished', 2500: 'refurbished', 3000: 'used', 4000: 'used', 5000: 'used', 6000: 'used', 7000: 'parts' };

async function live() {
  const tok = await (await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(`${creds.EBAY_APP_ID}:${creds.EBAY_CERT_ID}`).toString('base64') },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
  })).json();
  const u = new URL('https://api.ebay.com/buy/browse/v1/item_summary/search');
  u.searchParams.set('q', profile.query); u.searchParams.set('limit', '200');
  u.searchParams.set('filter', 'buyingOptions:{FIXED_PRICE|AUCTION},itemLocationCountry:GB');
  if (profile.categoryId) u.searchParams.set('category_ids', profile.categoryId);
  const r = await (await fetch(u, { headers: { authorization: 'Bearer ' + tok.access_token, 'x-ebay-c-marketplace-id': 'EBAY_GB' } })).json();
  return (r.itemSummaries || []).map((s) => {
    const p = s.price || s.currentBidPrice;
    const ship = s.shippingOptions && s.shippingOptions[0] && s.shippingOptions[0].shippingCost;
    return { id: s.itemId, title: s.title, price: p ? +p.value : null, currencyOk: !!p && p.currency === 'GBP', priceIsRange: false, postage: ship ? +ship.value : null, condition: CONDITION[s.conditionId] || 'unknown', soldDate: 'live' };
  });
}

function sold(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line, i) => {
    const [price, ...t] = line.split('|');
    return { id: 'sold' + i, title: t.join('|').trim(), price: parseFloat(price.replace(/[£,]/g, '')), currencyOk: true, priceIsRange: false, condition: 'unknown', soldDate: '2026-01-01' };
  });
}

const listings = flag === '--sold' ? sold(soldFile) : await live();
let kept = 0;
for (const l of listings) {
  const d = M.decide(l, profile);
  if (d.included) kept++;
  console.log(`${d.included ? 'KEEP' : 'DROP'}  £${l.price}  ${l.title.slice(0, 70)}${d.included ? '' : '   <- ' + d.reasons.join('; ')}`);
}
console.log(`\n${kept} kept, ${listings.length - kept} dropped, of ${listings.length}`);

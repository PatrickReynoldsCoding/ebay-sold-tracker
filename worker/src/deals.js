// Pure deal-finding logic: no network, so it can be tested.
import M from '../../lib/match.js';

const CONDITION_BY_ID = { 1000: 'new', 1500: 'new', 1750: 'new', 2000: 'refurbished', 2010: 'refurbished', 2020: 'refurbished', 2030: 'refurbished', 2500: 'refurbished', 3000: 'used', 4000: 'used', 5000: 'used', 6000: 'used', 7000: 'parts' };

export function toListing(s) {
  const price = s.price ? parseFloat(s.price.value) : null;
  const ship = s.shippingOptions && s.shippingOptions[0] && s.shippingOptions[0].shippingCost;
  return {
    id: String(s.itemId || '').replace(/^v1\|(\d+)\|.*$/, '$1'),
    title: s.title || '',
    price,
    currencyOk: !!s.price && s.price.currency === 'GBP',
    priceIsRange: false,
    postage: ship ? parseFloat(ship.value) : null,
    condition: CONDITION_BY_ID[s.conditionId] || 'unknown',
    bestOffer: false,
    soldDate: 'live', // autoMatch wants a date; active listings have none
    url: s.itemWebUrl,
  };
}

// Returns active listings that match the profile and cost at least dealPct% under its average.
export function findDeals(profile, summaries) {
  const { average, dealPct } = profile;
  if (!(average > 0) || !(dealPct > 0)) return [];
  const limit = average * (1 - dealPct / 100);
  const out = [];
  for (const s of summaries) {
    const l = toListing(s);
    if (!l.id || l.price == null) continue;
    const d = M.decide(l, { ...profile, includePostage: true });
    if (!d.included || d.price == null || d.price > limit) continue;
    out.push({ id: l.id, title: l.title, price: d.price, url: l.url, pctBelow: Math.round((1 - d.price / average) * 100) });
  }
  return out.sort((a, b) => a.price - b.price);
}

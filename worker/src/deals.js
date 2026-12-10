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

// The most a listing may cost (postage included) to count as a deal: a £ price wins over a %.
export function dealLimit(profile) {
  if (profile.dealPrice > 0) return +profile.dealPrice;
  if (profile.average > 0 && profile.dealPct > 0) return profile.average * (1 - profile.dealPct / 100);
  return null;
}

const minsLeft = (s, now) => (s.itemEndDate ? (Date.parse(s.itemEndDate) - now) / 60000 : Infinity);

// Active listings that match the profile, split into:
//  deals  - Buy It Now at or under the limit, or an auction at or under it that ends within auctionMins
//  offers - Buy It Now with Best Offer, asking more than the limit but no more than the average: worth an offer
export function findDeals(profile, summaries, { auctionMins = 20, now = Date.now() } = {}) {
  const limit = dealLimit(profile);
  const deals = [], offers = [];
  if (!limit) return { deals, offers };
  const ceiling = profile.average > 0 ? profile.average : limit * 1.5;
  for (const s of summaries) {
    const opts = s.buyingOptions || [];
    const isAuction = opts.includes('AUCTION');
    const l = toListing(isAuction && s.currentBidPrice ? { ...s, price: s.currentBidPrice } : s);
    if (!l.id || l.price == null) continue;
    const d = M.decide(l, { ...profile, includePostage: true });
    if (!d.included || d.price == null) continue;
    const base = { id: l.id, title: l.title, price: d.price, url: l.url, bestOffer: opts.includes('BEST_OFFER') };
    if (isAuction) {
      const left = minsLeft(s, now);
      if (d.price <= limit && left >= 0 && left <= auctionMins) deals.push({ ...base, kind: 'auction', minsLeft: Math.round(left) });
    } else if (d.price <= limit) {
      deals.push({ ...base, kind: 'buy it now' });
    } else if (base.bestOffer && d.price <= ceiling) {
      offers.push({ ...base, kind: 'offer', offer: Math.max(1, Math.floor(limit - (l.postage || 0))) });
    }
  }
  const byPrice = (a, b) => a.price - b.price;
  return { deals: deals.sort(byPrice), offers: offers.sort(byPrice) };
}

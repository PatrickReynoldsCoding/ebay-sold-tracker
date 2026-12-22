// Shared by the dashboard and the background worker: profile defaults, merging profiles written
// by Claude (via the Worker inbox), and pushing profiles + averages to the Cloudflare Worker.
(function (root) {
  const DEFAULTS = {
    exactCodes: '', requireAll: '', requireAny: '', exclude: '', conditions: ['new', 'used', 'refurbished', 'unknown'],
    enabled: true, minPrice: '', maxPrice: '', includePostage: false, excludeBestOffer: false, categoryId: '', dealPct: 0, dealPrice: 0,
  };

  // Adds or updates profiles by name. Returns the id of the last one touched.
  function mergeProfiles(trackers, incoming, newId) {
    let last = null;
    for (const p of incoming) {
      if (!p || !p.name || !p.query) throw new Error('every profile needs a name and a query');
      const existing = Object.values(trackers).find((t) => t.name === p.name);
      const id = existing ? existing.id : newId();
      // Alert settings belong to the owner: an update from Claude never changes an existing profile's.
      const mine = existing ? { dealPrice: existing.dealPrice, dealPct: existing.dealPct, enabled: existing.enabled } : {};
      if (existing && existing.group !== undefined) mine.group = existing.group; // so does the group they put it in
      trackers[id] = { ...DEFAULTS, ...(existing || { created: new Date().toISOString(), overrides: {} }), ...p, ...mine, id };
      last = id;
    }
    return last;
  }

  // Each profile with its average: last 3 months of counted sales (all sales when fewer than 3).
  async function buildProfiles(trackers, getListings) {
    const M = root.SPT_match;
    const d = new Date(); d.setUTCMonth(d.getUTCMonth() - 3);
    const cutoff = d.toISOString().slice(0, 10);
    const out = [];
    for (const t of Object.values(trackers)) {
      const ls = await getListings(t.id);
      const included = Object.values(ls).map((l) => ({ l, d: M.decide(l, t) })).filter((x) => x.d.included);
      const recent = included.filter((x) => x.l.soldDate >= cutoff);
      const prices = (recent.length >= 3 ? recent : included).map((x) => x.d.price);
      const { overrides, ...rules } = t;
      out.push({ ...rules, enabled: t.enabled !== false && +t.dealPrice > 0, average: prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null, sales: prices.length });
    }
    return out;
  }

  async function call(cfg, path, body) {
    const r = await fetch(cfg.url.replace(/\/$/, '') + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + cfg.token, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw new Error(r.status === 401 ? 'wrong token' : 'HTTP ' + r.status);
    return r.json();
  }

  const pushProfiles = (cfg, profiles) => call(cfg, '/sync', { profiles, config: { auctionMins: cfg.auctionMins || 20 } });
  const readProfiles = async (cfg) => (await call(cfg, '/profiles')).map(({ average, sales, ...rules }) => rules);
  const readInbox = (cfg) => call(cfg, '/inbox');
  const ackInbox = (cfg, names) => call(cfg, '/inbox/ack', { names });

  const api = { DEFAULTS, mergeProfiles, buildProfiles, pushProfiles, readProfiles, readInbox, ackInbox };
  root.SPT_sync = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);

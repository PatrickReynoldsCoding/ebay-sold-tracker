// Hourly: search eBay for each synced profile and ntfy when a listing is well under average.
import { findDeals } from './deals.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...CORS } });

async function ebayToken(env) {
  const cached = await env.KV.get('ebay-token', 'json');
  if (cached && cached.exp > Date.now() + 60000) return cached.token;
  const r = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + btoa(`${env.EBAY_APP_ID}:${env.EBAY_CERT_ID}`) },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
  });
  if (!r.ok) throw new Error('eBay token ' + r.status);
  const j = await r.json();
  await env.KV.put('ebay-token', JSON.stringify({ token: j.access_token, exp: Date.now() + j.expires_in * 1000 }), { expirationTtl: j.expires_in });
  return j.access_token;
}

async function search(profile, token) {
  const u = new URL('https://api.ebay.com/buy/browse/v1/item_summary/search');
  u.searchParams.set('q', profile.query);
  u.searchParams.set('limit', '200');
  u.searchParams.set('sort', 'newlyListed');
  u.searchParams.set('filter', 'buyingOptions:{FIXED_PRICE|AUCTION},itemLocationCountry:GB');
  if (profile.categoryId) u.searchParams.set('category_ids', profile.categoryId);
  const r = await fetch(u, { headers: { authorization: 'Bearer ' + token, 'x-ebay-c-marketplace-id': 'EBAY_GB' } });
  if (!r.ok) throw new Error(`eBay search ${r.status}`);
  return (await r.json()).itemSummaries || [];
}

async function notify(env, title, lines, url, tags, priority = 'default') {
  await fetch('https://ntfy.sh/' + env.NTFY_TOPIC, {
    method: 'POST',
    headers: { Title: title, Click: url, Tags: tags, Priority: priority },
    body: lines.join('\n'),
  });
}

const dealLine = (d) => `£${d.price.toFixed(2)} ${d.kind === 'auction' ? `auction, ${d.minsLeft} min left` : 'buy it now'}${d.bestOffer ? ' (best offer)' : ''}: ${d.title}`;
const offerLine = (d) => `Offer £${d.offer} (asking £${d.price.toFixed(2)}): ${d.title}`;

async function alertNew(env, key, list, title, line, tags, priority) {
  const seen = new Set((await env.KV.get(key, 'json')) || []);
  const fresh = list.filter((d) => !seen.has(d.id));
  if (!fresh.length) return 0;
  await notify(env, title, fresh.slice(0, 5).map(line).concat(fresh.length > 5 ? [`+${fresh.length - 5} more`] : []), fresh[0].url, tags, priority);
  fresh.forEach((d) => seen.add(d.id));
  await env.KV.put(key, JSON.stringify([...seen].slice(-500)));
  return fresh.length;
}

export async function run(env) {
  const profiles = (await env.KV.get('profiles', 'json')) || [];
  const token = await ebayToken(env);
  const report = [];
  const config = (await env.KV.get('config', 'json')) || {};
  for (const p of profiles.filter((x) => x.enabled !== false)) {
    try {
      const { deals, offers } = findDeals(p, await search(p, token), { auctionMins: config.auctionMins ?? 20 });
      const alerted = await alertNew(env, 'seen:' + p.id, deals, `Deal: ${p.name}`, dealLine, 'moneybag', 'high');
      const offered = await alertNew(env, 'offer:' + p.id, offers, `Offer: ${p.name}`, offerLine, 'speech_balloon');
      report.push({ id: p.id, name: p.name, deals: deals.length, alerted, offers: offers.length, offered });
    } catch (e) {
      report.push({ id: p.id, name: p.name, error: String(e.message || e) });
    }
  }
  return report;
}

export default {
  async scheduled(_e, env, ctx) { ctx.waitUntil(run(env)); },
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (req.headers.get('authorization') !== 'Bearer ' + env.SYNC_TOKEN) return json({ error: 'unauthorised' }, 401);
    const path = new URL(req.url).pathname;
    if (path === '/sync' && req.method === 'POST') {
      const { profiles, config } = await req.json();
      if (!Array.isArray(profiles)) return json({ error: 'profiles must be an array' }, 400);
      await env.KV.put('profiles', JSON.stringify(profiles));
      if (config) await env.KV.put('config', JSON.stringify(config));
      return json({ ok: true, count: profiles.length });
    }
    if (path === '/inbox' && req.method === 'POST') {
      const { profiles } = await req.json();
      if (!Array.isArray(profiles) || profiles.some((p) => !p || !p.name || !p.query)) return json({ error: 'every profile needs a name and a query' }, 400);
      const inbox = ((await env.KV.get('inbox', 'json')) || []).filter((x) => !profiles.some((p) => p.name === x.name));
      await env.KV.put('inbox', JSON.stringify([...inbox, ...profiles]));
      return json({ ok: true, waiting: inbox.length + profiles.length });
    }
    if (path === '/inbox') return json({ profiles: (await env.KV.get('inbox', 'json')) || [] });
    if (path === '/inbox/ack' && req.method === 'POST') {
      const { names } = await req.json();
      const inbox = ((await env.KV.get('inbox', 'json')) || []).filter((x) => !names.includes(x.name));
      await env.KV.put('inbox', JSON.stringify(inbox));
      return json({ ok: true, waiting: inbox.length });
    }
    if (path === '/profiles') return json((await env.KV.get('profiles', 'json')) || []);
    if (path === '/run') return json(await run(env));
    if (path === '/test') { await notify(env, 'Test', ['Test alert from your deal tracker'], 'https://www.ebay.co.uk', 'white_check_mark'); return json({ ok: true }); }
    return json({ error: 'not found' }, 404);
  },
};

// Sends a profile to the Worker inbox. The extension pulls it in within about a minute (while Chrome is open),
// saves it, and syncs it back to the Worker for deal alerts. No importing needed.
//   node scripts/push-profile.mjs profiles/mudita-kompakt.json [more.json ...]
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node scripts/push-profile.mjs <profile.json> ...'); process.exit(1); }
const creds = Object.fromEntries(readFileSync(homedir() + '/.config/ebay-sold-tracker/credentials.env', 'utf8')
  .split('\n').filter((l) => /^\w+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const profiles = files.flatMap((f) => [].concat(JSON.parse(readFileSync(f, 'utf8'))));

const r = await fetch((creds.WORKER_URL || 'https://ebay-deal-alerts.focus-tracker.workers.dev') + '/inbox', {
  method: 'POST',
  headers: { authorization: 'Bearer ' + creds.SYNC_TOKEN, 'content-type': 'application/json' },
  body: JSON.stringify({ profiles }),
});
console.log(r.status, await r.text());

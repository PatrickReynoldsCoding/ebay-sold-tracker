importScripts('lib/match.js', 'lib/sync.js');
// Opens the dashboard, remembers which tab belongs to which tracked item,
// and merges saved listings into storage one batch at a time.
const DASHBOARD = chrome.runtime.getURL('dashboard.html');

async function openDashboard() {
  const [tab] = await chrome.tabs.query({ url: DASHBOARD + '*' });
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: DASHBOARD });
  }
}

chrome.action.onClicked.addListener(openDashboard);

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove('tab:' + tabId));

let queue = Promise.resolve();
function saveListings(trackerId, listings) {
  const job = queue.then(async () => {
    const key = 'L:' + trackerId;
    const { trackers = {} } = await chrome.storage.local.get('trackers');
    if (!trackers[trackerId]) throw new Error('That tracked item no longer exists.');
    const store = (await chrome.storage.local.get(key))[key] || {};
    const now = new Date().toISOString();
    let added = 0, updated = 0;
    for (const l of listings) {
      if (store[l.id]) { updated++; store[l.id] = { ...store[l.id], ...l, lastSeen: now }; }
      else { added++; store[l.id] = { ...l, firstSeen: now, lastSeen: now }; }
    }
    trackers[trackerId].lastChecked = now;
    await chrome.storage.local.set({ [key]: store, trackers });
    return { added, updated, total: Object.keys(store).length, name: trackers[trackerId].name };
  });
  queue = job.catch(() => {});
  return job;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    switch (msg.type) {
      case 'openSearch': {
        const tab = await chrome.tabs.create({ url: msg.url });
        await chrome.storage.session.set({ ['tab:' + tab.id]: msg.trackerId });
        return { ok: true };
      }
      case 'whichTracker': {
        const k = 'tab:' + (sender.tab && sender.tab.id);
        return { trackerId: (await chrome.storage.session.get(k))[k] || null };
      }
      case 'linkTab': {
        await chrome.storage.session.set({ ['tab:' + sender.tab.id]: msg.trackerId });
        return { ok: true };
      }
      case 'save':
        return { ok: true, ...(await saveListings(msg.trackerId, msg.listings)) };
      case 'openDashboard':
        await openDashboard();
        return { ok: true };
    }
  })().then(reply, (e) => reply({ ok: false, error: e.message }));
  return true;
});


// ---- profiles written by Claude arrive through the Worker inbox: pull them in without any clicking ----
async function pullInbox() {
  const { alertsConfig: cfg } = await chrome.storage.local.get('alertsConfig');
  if (!cfg || !cfg.url || !cfg.token) return;
  const { profiles } = await SPT_sync.readInbox(cfg);
  if (!profiles.length) return;
  const { trackers = {} } = await chrome.storage.local.get('trackers');
  SPT_sync.mergeProfiles(trackers, profiles, () => Math.random().toString(36).slice(2, 10));
  await chrome.storage.local.set({ trackers });
  await SPT_sync.ackInbox(cfg, profiles.map((p) => p.name));
  const built = await SPT_sync.buildProfiles(trackers, async (id) => (await chrome.storage.local.get('L:' + id))['L:' + id] || {});
  await SPT_sync.pushProfiles(cfg, built);
}
chrome.alarms.create('inbox', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'inbox') pullInbox().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => pullInbox().catch(() => {}));
chrome.runtime.onInstalled.addListener(() => pullInbox().catch(() => {}));

// ---- keep the Worker in step: any change to a profile or to saved sales syncs it ~30 s later ----
async function syncNow() {
  const { alertsConfig: cfg, trackers = {} } = await chrome.storage.local.get(['alertsConfig', 'trackers']);
  if (!cfg || !cfg.url || !cfg.token) return;
  const built = await SPT_sync.buildProfiles(trackers, async (id) => (await chrome.storage.local.get('L:' + id))['L:' + id] || {});
  await SPT_sync.pushProfiles(cfg, built);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && Object.keys(changes).some((k) => k === 'trackers' || k.startsWith('L:'))) {
    chrome.alarms.create('sync', { delayInMinutes: 0.5 }); // re-creating the alarm restarts the wait
  }
});
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'sync') syncNow().catch(() => {}); });

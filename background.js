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

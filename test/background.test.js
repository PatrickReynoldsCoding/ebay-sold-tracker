// Runs background.js with a fake chrome API and goes through a group check.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ITEMS = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), url: 'https://www.ebay.co.uk/sch/' + id }));

function start() {
  const on = {};
  const event = (name) => ({ addListener: (f) => (on[name] = on[name] || []).push(f) });
  const area = (data) => ({
    data,
    get: async (k) => structuredClone(Object.fromEntries([].concat(k).filter((x) => x in data).map((x) => [x, data[x]]))),
    set: async (o) => { Object.assign(data, structuredClone(o)); },
    remove: async (k) => { delete data[k]; },
  });
  const local = area({ trackers: Object.fromEntries(ITEMS.map((i) => [i.id, { id: i.id, name: i.name }])) });
  const session = area({});
  const visited = [], removed = [], activated = [];
  const chrome = {
    runtime: { getURL: (p) => 'chrome-extension://x/' + p, onMessage: event('message'), onStartup: event('startup'), onInstalled: event('installed') },
    action: { onClicked: event('clicked') },
    windows: { update: async () => {} },
    tabs: {
      onRemoved: event('removed'),
      query: async () => [{ id: 1, windowId: 1 }],
      create: async ({ url }) => { visited.push(url); return { id: 7 }; },
      update: async (id, o) => { if (o.url) visited.push(o.url); if (o.active) activated.push(id); },
      remove: async (id) => { removed.push(id); on.removed.forEach((f) => f(id)); },
    },
    alarms: { create() {}, clear() {}, onAlarm: event('alarm') },
    storage: { local, session, onChanged: event('changed') },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8'),
    { chrome, importScripts() {}, setTimeout: (f) => setTimeout(f, 0), SPT_sync: {}, console, Date, Promise });
  const send = (msg, tabId = 7) => new Promise((r) => on.message[0](msg, { tab: { id: tabId } }, r));
  return {
    send, visited, removed, activated, local, session,
    run: () => session.data.run,
    alarm: (name) => on.alarm.forEach((f) => f({ name })),
    closeTab: (id) => Promise.all(on.removed.map((f) => f(id))),
    begin: () => send({ type: 'startRun', path: 'g', items: ITEMS }),
    done: (result, more = false, tabId) => send({ type: 'pageDone', result, more }, tabId),
  };
}

test('a group check goes through every item in one tab, then closes it and reports', async () => {
  const b = start();
  await b.begin();
  await b.done('saved');
  assert.equal((await b.send({ type: 'whichTracker' })).trackerId, 'b');
  await b.done('empty');
  await b.done('saved', true);
  assert.deepEqual(b.visited, ITEMS.map((i) => i.url));
  assert.deepEqual(b.removed, [7]);
  assert.equal(b.run().state, 'done');
  assert.deepEqual([b.run().empty, b.run().more], [['B'], ['C']]);
  assert.ok(b.local.data.trackers.b.lastChecked, 'an item with nothing sold still counts as checked');
});

test('a page that is not results stops the check until the owner has dealt with it', async () => {
  const b = start();
  await b.begin();
  await b.done('blocked');
  assert.equal(b.run().state, 'stuck');
  assert.deepEqual(b.activated, [7]);
  assert.equal(b.visited.length, 1);
  await b.done('saved');
  assert.equal(b.run().state, 'going');
  assert.equal(b.visited.length, 2);
});

test('a page that never answers asks for the owner', async () => {
  const b = start();
  await b.begin();
  b.alarm('run-stuck');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(b.run().state, 'stuck');
});

test('Stop and closing the tab both end the check', async () => {
  for (const end of [(b) => b.send({ type: 'stopRun' }), (b) => b.closeTab(7)]) {
    const b = start();
    await b.begin();
    await end(b);
    await b.done('saved');
    assert.equal(b.run().state, 'stopped');
    assert.equal(b.visited.length, 1);
  }
});

test('other eBay tabs do not move the check on, and a second check cannot start', async () => {
  const b = start();
  await b.begin();
  await b.done('saved', false, 99);
  assert.equal(b.run().at, 0);
  assert.equal((await b.begin()).ok, false);
});

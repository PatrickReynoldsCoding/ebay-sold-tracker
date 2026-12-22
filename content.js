// Runs on ebay.co.uk search pages. On a sold-items search it reads the results
// and shows a small panel to save them to one of your tracked items.
// It only reads the page in this tab — it never fetches other pages itself.
(async function () {
  const url = new URL(location.href);
  const isSold = url.searchParams.get('LH_Sold') === '1';
  if (!isSold) return;

  const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const send = (msg) => chrome.runtime.sendMessage(msg);

  // eBay can fill the results in after the page "loads", so wait for them (up to 10 s).
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && !SPT_parse.parseSoldPage(document).length; i++) await sleep(250);

  let listings = SPT_parse.parseSoldPage(document);
  let usable = listings.filter(SPT_parse.usable);

  const { trackers = {} } = await chrome.storage.local.get('trackers');
  const list = Object.values(trackers).sort((a, b) => a.name.localeCompare(b.name));
  const linked = (await send({ type: 'whichTracker' })).trackerId;
  const query = url.searchParams.get('_nkw') || (document.querySelector('#gh-ac') || {}).value || '';
  const byQuery = list.find((t) => norm(t.query) === norm(query));
  const preselect = (trackers[linked] && linked) || (byQuery && byQuery.id) || '';

  // ---- panel (shadow DOM so eBay's styles don't leak in) ----
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483646;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      .p { font: 14px/1.4 system-ui, sans-serif; color: #0b0b0b; background: #fcfcfb; width: 300px;
           border: 1px solid #d6d5d0; border-radius: 10px; box-shadow: 0 6px 24px rgba(0,0,0,.18); padding: 12px 14px; }
      .top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
      b { font-weight: 600; }
      .x { border: 0; background: none; font-size: 18px; cursor: pointer; color: #52514e; padding: 0 4px; }
      .muted { color: #52514e; font-size: 13px; }
      select, button.go { font: inherit; width: 100%; margin-top: 8px; padding: 7px 8px; border-radius: 6px; border: 1px solid #c3c2b7; background: #fff; color: inherit; }
      button.go { background: #2a78d6; color: #fff; border-color: #2a78d6; cursor: pointer; font-weight: 600; }
      button.go:disabled { opacity: .5; cursor: default; }
      .status { margin-top: 8px; font-size: 13px; }
      .ok { color: #0a6b0a; } .err { color: #b3261e; }
      a { color: #2a78d6; cursor: pointer; text-decoration: underline; font-size: 13px; }
      .min { display: none; }
      .p.collapsed .body { display: none; }
      @media (prefers-color-scheme: dark) {
        .p { background: #1f1f1e; color: #f0efec; border-color: #3a3936; }
        .muted, .x { color: #c3c2b7; }
        select { background: #2a2a28; border-color: #4a4945; }
        .ok { color: #5cc25c; } .err { color: #f28b82; } a { color: #6aa6ef; }
      }
    </style>
    <div class="p">
      <div class="top"><b>Sold Price Tracker</b><button class="x" title="Hide">×</button></div>
      <div class="body">
        <div class="muted" id="found"></div>
        <select id="pick"></select>
        <button class="go" id="save">Save this page</button>
        <div class="status" id="status"></div>
        <div style="margin-top:8px"><a id="dash">Open dashboard</a></div>
      </div>
    </div>`;
  document.documentElement.appendChild(host);

  const $ = (id) => root.getElementById(id);
  const found = $('found'), pick = $('pick'), save = $('save'), status = $('status');

  const skipped = listings.length - usable.length;
  found.textContent = `${usable.length} sold listing${usable.length === 1 ? '' : 's'} with a £ price and date on this page` +
    (skipped ? ` (${skipped} skipped: price range or no date)` : '') + '.';

  const none = document.createElement('option');
  none.value = ''; none.textContent = list.length ? 'Choose a tracked item…' : 'No tracked items yet: add one in the dashboard';
  pick.appendChild(none);
  // Items in no group first, then each group with its own heading ("Phones › Gaming").
  const groupOf = (t) => (t.group || '').split('/').join(' › ');
  for (const name of [...new Set(list.map(groupOf))].sort((a, b) => a.localeCompare(b))) {
    let into = pick;
    if (name) { into = document.createElement('optgroup'); into.label = name; pick.appendChild(into); }
    for (const t of list.filter((x) => groupOf(x) === name)) {
      const o = document.createElement('option');
      o.value = t.id; o.textContent = t.name;
      into.appendChild(o);
    }
  }
  pick.value = preselect;
  const sync = () => { save.disabled = !pick.value || !usable.length; };
  pick.addEventListener('change', sync);
  sync();

  function setStatus(text, cls) { status.textContent = text; status.className = 'status ' + (cls || ''); }

  const nextPage = () => document.querySelector('a.pagination__next:not([aria-disabled="true"])');

  // Returns whether the page was saved.
  async function doSave() {
    if (!pick.value) return false;
    let saved = false;
    save.disabled = true;
    setStatus('Saving…');
    listings = SPT_parse.parseSoldPage(document);
    usable = listings.filter(SPT_parse.usable);
    try {
      const r = await send({ type: 'save', trackerId: pick.value, listings: usable });
      if (!r.ok) throw new Error(r.error);
      await send({ type: 'linkTab', trackerId: pick.value });
      setStatus(`Saved to “${r.name}”: ${r.added} new, ${r.updated} already saved. ${r.total} in total.` +
        (nextPage() ? ' Go to the next page to save more.' : ''), 'ok');
      saved = true;
    } catch (e) {
      setStatus('Could not save: ' + e.message, 'err');
    }
    sync();
    return saved;
  }

  save.addEventListener('click', doSave);
  $('dash').addEventListener('click', () => send({ type: 'openDashboard' }));
  root.querySelector('.x').addEventListener('click', () => host.remove());

  // Save automatically when this tab was opened from the tracker, or the search matches a tracked item.
  let result = 'failed';
  if (preselect && usable.length) result = (await doSave()) ? 'saved' : 'failed';
  else if (!usable.length && listings.length === 0) {
    setStatus('No results found on this page. eBay may have changed its page layout.', 'err');
  }
  // A check or error page from eBay has no search box, so a group check stops there instead of carrying on.
  const isResultsPage = !!document.querySelector('#gh-ac, .srp-results');
  if (!usable.length) result = isResultsPage ? 'empty' : 'blocked';
  await send({ type: 'pageDone', result, more: !!nextPage() });
})();

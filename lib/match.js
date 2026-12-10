// Decides whether a sold listing is exactly the tracked item, with a reason for every rejection.
(function (root) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokens = (s) => s.split(/[^A-Za-z0-9]+/).filter(Boolean);

  // "HAC-001" matches "HAC-001", "HAC 001", "hac001" — but only as a whole code.
  function codePattern(code) {
    return tokens(code).map(esc).join('[\\s\\-_./]*');
  }

  // A code is "clean" when nothing glued after it makes it a different version:
  // "HAC-001(-01)", "HAC-001 (01)", "HAC-001-01", "HAC-001A" are all rejected.
  function findCode(title, code) {
    const p = codePattern(code);
    if (!p) return { clean: false, variant: null };
    const any = new RegExp(`(?<![A-Za-z0-9])${p}`, 'gi');
    let clean = false, variant = null, m;
    while ((m = any.exec(title))) {
      const rest = title.slice(m.index + m[0].length);
      // Version suffixes are short (1–2 digits) and glued on; "HAC-001 - 2017" or
      // "HAC-001 (2017)" are dates, not versions.
      const suffix = rest.match(/^(?:[A-Za-z0-9]+|\s*[([]\s*-?\s*\d{1,2}(?!\d)\s*[)\]]?|\s*-\d{1,2}(?!\d)|-\s*\d{1,2}(?!\d))/);
      if (suffix) variant = variant || (m[0] + suffix[0]).trim();
      else clean = true;
    }
    return { clean, variant };
  }

  // Words and phrases match whole words: "case" will not match "showcase".
  function hasPhrase(title, phrase) {
    const t = tokens(phrase);
    if (!t.length) return false;
    return new RegExp(`(?<![A-Za-z0-9])${t.map(esc).join('[\\s\\-_./+]+')}(?![A-Za-z0-9])`, 'i').test(title);
  }

  const list = (v) => (Array.isArray(v) ? v : String(v || '').split(','))
    .map((s) => s.trim()).filter(Boolean);

  const CONDITION_LABELS = { new: 'New', used: 'Used', refurbished: 'Refurbished', parts: 'For parts', unknown: 'Not stated' };

  function salePrice(l, tracker) {
    return tracker.includePostage && l.postage ? l.price + l.postage : l.price;
  }

  // Returns { auto: bool, reasons: [string], variant }.
  function autoMatch(l, tracker) {
    const reasons = [];
    const title = l.title || '';

    if (!l.soldDate) reasons.push('No sold date on the listing');
    if (l.price == null || !l.currencyOk) reasons.push('No £ price');
    if (l.priceIsRange) reasons.push('Price is a range (multi-option listing)');

    for (const code of list(tracker.exactCodes)) {
      const f = findCode(title, code);
      if (f.variant && !f.clean) reasons.push(`Different version: “${f.variant}”, not ${code}`);
      else if (f.variant && f.clean) reasons.push(`Mentions both ${code} and “${f.variant}”`);
      else if (!f.clean) reasons.push(`Model code ${code} not in the title`);
    }
    for (const w of list(tracker.requireAll)) {
      if (!hasPhrase(title, w)) reasons.push(`Missing “${w}”`);
    }
    // requireAny: groups separated by ";" must all be satisfied; inside a group any one word is enough.
    for (const group of String(tracker.requireAny || '').split(';').map(list).filter((g) => g.length)) {
      if (!group.some((w) => hasPhrase(title, w))) reasons.push(`Missing one of: ${group.join(', ')}`);
    }
    for (const w of list(tracker.exclude)) {
      if (hasPhrase(title, w)) reasons.push(`Contains “${w}”`);
    }
    const conds = tracker.conditions || ['new', 'used', 'refurbished', 'unknown'];
    if (tracker.excludeBestOffer && l.bestOffer) reasons.push('Best offer accepted (agreed price unknown)');
    if (!conds.includes(l.condition)) reasons.push(`Condition: ${CONDITION_LABELS[l.condition] || l.condition}`);

    const p = l.price != null ? salePrice(l, tracker) : null;
    if (p != null && tracker.minPrice !== '' && tracker.minPrice != null && p < +tracker.minPrice) reasons.push(`Below £${tracker.minPrice}`);
    if (p != null && tracker.maxPrice !== '' && tracker.maxPrice != null && p > +tracker.maxPrice) reasons.push(`Above £${tracker.maxPrice}`);

    return { auto: reasons.length === 0, reasons };
  }

  // Final decision: your manual choice wins over the rules, but never over unusable data.
  function decide(l, tracker) {
    const r = autoMatch(l, tracker);
    const override = (tracker.overrides || {})[l.id] || null;
    const unusable = !l.soldDate || l.price == null || !l.currencyOk || l.priceIsRange;
    const included = unusable ? false : override === 'in' ? true : override === 'out' ? false : r.auto;
    return { ...r, override, included, price: l.price != null ? salePrice(l, tracker) : null };
  }

  function median(xs) {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function monthly(sales) {
    const by = new Map();
    for (const s of sales) {
      const k = s.soldDate.slice(0, 7);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(s.price);
    }
    return [...by.keys()].sort().map((k) => {
      const ps = by.get(k);
      return {
        month: k, count: ps.length,
        avg: ps.reduce((a, b) => a + b, 0) / ps.length,
        median: median(ps), min: Math.min(...ps), max: Math.max(...ps),
      };
    });
  }

  const api = { findCode, hasPhrase, autoMatch, decide, monthly, median, list, codePattern, CONDITION_LABELS };
  root.SPT_match = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);

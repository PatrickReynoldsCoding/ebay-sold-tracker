// Reads sold listings from an eBay search results page (a DOM Document).
// eBay changes its markup often, so this relies on text patterns ("Sold 12 Nov 2026",
// "£123.45") and /itm/ links more than on class names. Handles both the older
// `li.s-item` layout and the 2025+ `li.s-card` layout.
(function (root) {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  const CONDITIONS = [
    ['parts', /\b(parts only|for parts or not working|for parts)\b/i],
    ['refurbished', /\brefurbished\b/i],
    ['new', /\b(brand new|new \(other\)|new other|new with box|new without box|^new$|open box)\b/i],
    ['used', /\b(pre-owned|used)\b/i],
  ];

  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

  // Text of an element with a space between every text node, so separate spans
  // ("Best offer accepted" + "Free postage") never run together.
  function textOf(el) {
    const parts = [];
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) parts.push(c.nodeValue);
        else if (c.nodeType === 1 && !/^(SCRIPT|STYLE)$/.test(c.nodeName)) walk(c);
      }
    };
    walk(el);
    return clean(parts.join(' '));
  }

  function parseSoldDate(text) {
    let m = text.match(/\bSold\s+(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})\b/);
    let d, mon, y;
    if (m) { d = +m[1]; mon = MONTHS[m[2].toLowerCase()]; y = +m[3]; }
    else {
      m = text.match(/\bSold\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
      if (!m) return null;
      mon = MONTHS[m[1].toLowerCase()]; d = +m[2]; y = +m[3];
    }
    if (!mon || d < 1 || d > 31) return null;
    return `${y}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function parseMoney(s) {
    const m = (s || '').match(/£\s*([\d,]+(?:\.\d{1,2})?)/);
    return m ? Math.round(parseFloat(m[1].replace(/,/g, '')) * 100) / 100 : null;
  }

  function parsePostage(text) {
    if (/\bfree (postage|delivery|shipping)\b/i.test(text)) return 0;
    const m = text.match(/\+?\s*£\s*([\d,]+(?:\.\d{1,2})?)\s+(?:postage|delivery|shipping)/i);
    return m ? parseFloat(m[1].replace(/,/g, '')) : null;
  }

  function parseCondition(card, text) {
    const el = card.querySelector('.s-card__subtitle, .su-item-card__subtitle, .SECONDARY_INFO, .s-item__subtitle');
    const sources = [el ? clean(el.textContent) : '', text];
    for (const src of sources) {
      for (const [key, re] of CONDITIONS) if (re.test(src)) return key;
    }
    return 'unknown';
  }

  function itemIdFrom(card, link) {
    const attr = card.getAttribute('data-listingid');
    if (attr && /^\d{9,}$/.test(attr)) return attr;
    const href = link ? link.getAttribute('href') || '' : '';
    const m = href.match(/\/itm\/(?:[^/?#]+\/)?(\d{9,})/);
    return m ? m[1] : null;
  }

  function parseCard(card) {
    const link = card.querySelector('a[href*="/itm/"]');
    const id = itemIdFrom(card, link);
    if (!id || /^1234567/.test(id)) return null; // eBay's placeholder "Shop on eBay" card
    const titleEl = card.querySelector('.s-card__title, .su-item-card__title, .s-item__title');
    let title = clean((titleEl || link || card).textContent)
      .replace(/^New listing\s*/i, '')
      .replace(/\s*Opens in a new window or tab\s*$/i, '');
    if (!title || /^shop on ebay$/i.test(title)) return null;

    const text = textOf(card);
    const priceEl = card.querySelector('.s-card__price, .su-item-card__price, .s-item__price');
    // Skip a struck-through asking price, so when eBay shows the agreed offer price we use it.
    // (When it doesn't, the listing is still flagged bestOffer and can be left out.)
    let priceText = '';
    if (priceEl) {
      const c = priceEl.cloneNode(true);
      c.querySelectorAll('.STRIKETHROUGH, s, del').forEach((n) => n.remove());
      priceText = clean(c.textContent) || clean(priceEl.textContent);
    }
    const priceSource = priceText || text;
    const isRange = /£[\d,.]+\s*to\s*£/i.test(priceSource);
    const price = parseMoney(priceSource);
    const strike = card.querySelector('.STRIKETHROUGH, s, del');

    return {
      id,
      title,
      price,
      priceIsRange: isRange,
      currencyOk: /£/.test(priceSource),
      postage: parsePostage(text),
      soldDate: parseSoldDate(text),
      condition: parseCondition(card, text),
      bestOffer: /best offer accepted/i.test(text) || !!(strike && /£/.test(strike.textContent)),
      url: `https://www.ebay.co.uk/itm/${id}`,
      image: (card.querySelector('img') || {}).src || '',
    };
  }

  function parseSoldPage(doc) {
    const cards = doc.querySelectorAll('li.s-card, li.su-item-card, li.s-item, li[data-listingid]');
    const seen = new Set();
    const out = [];
    for (const card of cards) {
      const l = parseCard(card);
      if (!l || seen.has(l.id)) continue;
      seen.add(l.id);
      out.push(l);
    }
    return out;
  }

  // Only listings with a sold date, a single £ price, are usable for prices.
  const usable = (l) => l.soldDate && l.price != null && !l.priceIsRange && l.currencyOk;

  const api = { parseSoldPage, parseCard, parseSoldDate, parseMoney, parsePostage, usable };
  root.SPT_parse = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);

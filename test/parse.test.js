const test = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const { parseSoldPage, parseSoldDate, usable } = require('../lib/parse.js');

// Shapes copied from eBay's two search-result layouts (2025+ s-card and older s-item).
const html = `
<ul class="srp-results">
  <li class="s-item"><a href="https://ebay.com/itm/123456"><div class="s-item__title">Shop on eBay</div></a>
    <span class="s-item__price">£20.00</span></li>

  <li class="s-card" data-listingid="356789012345">
    <div class="s-card__caption"><span>Sold  12 Nov 2026</span></div>
    <a href="https://www.ebay.co.uk/itm/356789012345?hash=x"><div class="s-card__title"><span>New listing</span><span>Nintendo Switch HAC-001 Grey Console</span><span>Opens in a new window or tab</span></div></a>
    <div class="s-card__subtitle"><span>Pre-owned</span> · <span>Nintendo Switch</span></div>
    <span class="s-card__price">£134.99</span>
    <div><span>+£6.50 postage</span></div>
    <img src="https://i.ebayimg.com/x.jpg">
  </li>

  <li class="s-card" data-listingid="356789012346">
    <div class="s-card__caption"><span>Sold  3 Oct 2026</span></div>
    <a href="https://www.ebay.co.uk/itm/356789012346"><div class="s-card__title"><span>Nintendo Switch HAC-001(-01) Neon</span></div></a>
    <div class="s-card__subtitle"><span>Pre-owned</span></div>
    <span class="s-card__price"><span class="STRIKETHROUGH">£180.00</span> £165.00</span>
    <span>Best offer accepted</span><span>Free postage</span>
  </li>

  <li class="s-item s-item__pl-on-bottom">
    <div class="s-item__caption"><span class="s-item__caption--signal POSITIVE"><span>Sold  28 Aug 2026</span></span></div>
    <a class="s-item__link" href="https://www.ebay.co.uk/itm/Nintendo-Switch/256111222333?var=1">
      <div class="s-item__title"><span role="heading">Nintendo Switch Console HAC-001 Boxed</span></div></a>
    <div class="s-item__subtitle"><span class="SECONDARY_INFO">Parts only</span></div>
    <span class="s-item__price"><span class="POSITIVE">£1,050.00</span></span>
    <span class="s-item__shipping">Free delivery</span>
  </li>

  <li class="s-card" data-listingid="356789012347">
    <div class="s-card__caption"><span>Sold  1 Nov 2026</span></div>
    <a href="https://www.ebay.co.uk/itm/356789012347"><div class="s-card__title">Switch accessories bundle</div></a>
    <span class="s-card__price">£5.00 to £12.00</span>
  </li>
</ul>`;

test('parses both layouts and skips the placeholder card', () => {
  const doc = new JSDOM(html).window.document;
  const ls = parseSoldPage(doc);
  assert.equal(ls.length, 4);

  const [a, b, c, d] = ls;
  assert.equal(a.id, '356789012345');
  assert.equal(a.title, 'Nintendo Switch HAC-001 Grey Console');
  assert.equal(a.price, 134.99);
  assert.equal(a.postage, 6.5);
  assert.equal(a.soldDate, '2026-11-12');
  assert.equal(a.condition, 'used');
  assert.equal(a.bestOffer, false);

  assert.equal(b.price, 165); // the sale price, not the struck-through £180 asking price
  assert.equal(b.bestOffer, true);
  assert.equal(b.postage, 0);

  assert.equal(c.id, '256111222333');
  assert.equal(c.price, 1050);
  assert.equal(c.soldDate, '2026-08-28');
  assert.equal(c.condition, 'parts');

  assert.equal(d.priceIsRange, true);
  assert.ok(!usable(d));
});

test('sold date formats', () => {
  assert.equal(parseSoldDate('Sold  5 Jan 2026'), '2026-01-05');
  assert.equal(parseSoldDate('Sold Jan 5, 2026'), '2026-01-05');
  assert.equal(parseSoldDate('Sold by seller'), null);
});

const test = require('node:test');
const assert = require('node:assert');
const { decide } = require('../lib/match.js');
const profile = require('../profiles/mudita-kompakt.json');

const L = (title, price = 220) => ({ id: '1', title, price, currencyOk: true, priceIsRange: false, soldDate: '2026-11-01', condition: 'used' });
const kept = (t, p) => decide(L(t, p), profile).included;

test('mudita-kompakt keeps real phone listings, including typos', () => {
  for (const t of [
    'Mudita Kompakt minimalist mobile phone',
    'Mudita Kompakt E-Ink Pebble Gray 32GB Global Unlocked 100% Battery Boxed',
    'Mudita Kompackt mobile phone (unlocked to all networks) new condition',
    'Mudita Kompakt | Minimalist Phone | E-Ink | Pebble Gray - NEW',
  ]) assert.ok(kept(t), t);
});

test('mudita-kompakt drops springs, other brands, other Mudita products and accessories', () => {
  for (const t of [
    'Turbosmart Kompact Dual Port BOV Dump Valve Ford Fiesta ST180',
    'Kompakt lowering springs 30mm Ford Focus',
    'Ford Focus St225 Kompact Turbosmart Uprated Recirculating Valve',
    'BNIB Kompact9 Fully Retractable Dog Ball Thrower',
    'Mudita Pure minimalist phone',
    'Mudita Kompakt phone case cover silicone',
    'Mudita Kompakt screen protector tempered glass',
    'Mudita Kompakt faulty for parts',
    'BOOX Palma 2 128GB E-Ink Android Reader',
  ]) assert.ok(!kept(t, t.includes('case') || t.includes('protector') ? 12 : 220), t);
});

test('mudita-kompakt drops prices that are clearly not a phone', () => {
  assert.ok(!kept('Mudita Kompakt minimalist phone', 15));
});

const rog = require('../profiles/asus-rog-phone-8-16gb-ram.json');
const thor = require('../profiles/ayn-thor-max-16gb.json');
const keep = (profile, title, price) => decide(L(title, price), profile).included;

test('ROG Phone 8 (16GB RAM) keeps 16GB phones, Pro or not, and drops 12GB and 24GB', () => {
  for (const [t, p] of [
    ['Asus ROG Phone 8 UNlocked any carrier 512 GB Google Play MobilePhone', 480],
    ['Asus ROG Phone 8 5G Phantom Black 512GB + 16GB Dual-SIM Unlocked', 600],
    ['ASUS ROG Phone8 16GB RAM 256GB Rebel Grey', 520],
    ['ASUS ROG Phone 8 Pro Unlocked 512GB 16GB RAM Google Play Gaming Phone GOOD', 417],
  ]) assert.ok(keep(rog, t, p), t);
  for (const [t, p] of [
    ['Asus ROG Phone 8 5G 6.78 50MP Android Google Play Global 256GB 12GB RAM', 420],
    ['Asus ROG Phone 8 Pro 1TB Black 24GB Android AMOLED 165Hz BUNDLE', 670],
    ['Asus ROG Phone 8 Pro Unlocked Android Gaming Phone Full Working', 420],
    ['Asus ROG Phone 8pro Android Google Play Global', 500],
    ['Asus ROG Phone 9 5G 16GB 512GB', 700],
    ['ASUS ROG Phone 6 16+512GB Unlocked', 480],
    ['For ASUS ROG Phone 8 16GB idewei Leather Phone Case', 24],
    ['65W Charger USB-C For Asus ROG Phone 8 Pro', 350],
  ]) assert.ok(!keep(rog, t, p), t);
});

test('AYN Thor Max (16GB) keeps Max / 16GB consoles and drops Pro, Base and accessories', () => {
  for (const [t, p] of [
    ['AYN Thor Max Black 16GB RAM 512GB Dual Screen OLED Android Retro Handheld', 505],
    ['AYN Thor 16GB RAM 1 TB ROM Android 13 Handheld Game Console Sealed Box Batch 7', 600],
    ['AYN Thor 1TB Max Gaming Handheld Console With 256GB Micro SD Card', 401],
    ['Ayn Thor Max 16gb 512gb Rainbow Handheld Console boxed with grips TPU shell', 549],
  ]) assert.ok(keep(thor, t, p), t);
  for (const [t, p] of [
    ['AYN Thor Pro Black 12GB/256GB Boxed Bundle', 430],
    ['AYN Thor 8GB RAM 128GB Space Android 13 Handheld Console Black Sealed Batch 7', 390],
    ['AYN Thor Base 8+128GB Black (Batch 3)', 496],
    ['AYN Thor Ergonomic Grip 3D Printed Handheld Gaming Handle', 13],
    ['Original Small Retroid 5 Flip 2 & Ayn Thor Analogue Thumbsticks Yellow Pair', 14],
    ['Sealed AYN Thor Pro 12gb/512gb Black', 833],
  ]) assert.ok(!keep(thor, t, p), t);
});

const sd = require('../profiles/snapdragon-8-gen2-gen3-16gb.json');

test('Snapdragon 8 Gen 2/3 with 16GB+ keeps matching devices of any type', () => {
  for (const [t, p] of [
    ['OnePlus 11 5G-16GB RAM-256GB storage-Snapdragon 8 Gen 2-Black-Unlocked', 229],
    ['AYN Thor Max White | 16GB+512GB | Batch 6 | Snapdragon 8 Gen 2 |', 483],
    ['Lenovo Yoga Tab Plus 12.7" 3K Tablet Snapdragon 8 Gen 3 16GB 256GB', 899],
    ['OnePlus 12 5G 6.82\'\' 512GB/16GB ROM SD8+Gen3 50MP Unlocked', 440],
    ['REDMAGIC 9 Pro 24GB 1TB Snapdragon 8Gen3 gaming phone', 700],
  ]) assert.ok(keep(sd, t, p), t);
  for (const [t, p] of [
    ['Samsung Galaxy S24 Ultra 12GB 256GB Snapdragon 8 Gen 3', 700],
    ['Xiaomi 13T Pro 16GB Dimensity 9200+', 400],
    ['Phone 16GB 512GB Snapdragon 8 Elite', 800],
    ['Phone 16GB Snapdragon 8+ Gen 1 6.8 inch', 400],
    ['Phone 16GB Snapdragon 8s Gen 3', 400],
    ['Xiaomi 14 Pro, 16GB+1TB, 6.73 inch Snapdragon 8 Gen 3 Octa Core', 1330],
    ['Snapdragon 8 Gen 2 16GB tablet screen protector film', 10],
    ['OnePlus 11 5G 16GB Snapdragon 8 Gen 2', 1500],
  ]) assert.ok(!keep(sd, t, p), t);
});

const zen = require('../profiles/asus-zenfone-10-16gb.json');

test('Zenfone 10 (16GB) keeps the 16GB/512GB model and drops 8GB models and other Zenfones', () => {
  for (const [t, p] of [
    ['ASUS Zenfone 10 512GB 16GB Snapdragon 8 Gen 2 50MP 5.9 Black Unlocked', 557],
    ['ASUS Zenfone 10 16GB RAM / 512GB Storage Excellent Condition Unlocked Red', 500],
    ['Asus Zenfone10 512GB Midnight Black', 480],
  ]) assert.ok(keep(zen, t, p), t);
  for (const [t, p] of [
    ['ASUS Zenfone 10 256GB 8GB RAM Eclipse Red SIM Free Unlocked', 499],
    ['ASUS ZenFone 10 DUAL SIM SIM Free 8GB RAM 128GB ROM Unlocked', 466],
    ['Asus Zenfone 10 8/256GB Black Unlocked', 560],
    ['ASUS Zenfone 11 Ultra 16GB 512GB', 600],
    ['For Asus Zenfone 10 16GB 512GB idewei Leather Phone Case', 24],
    ['Asus Zenfone 10 AI2302 AMOLED Display Touch Digitizer Assembly 512GB', 55],
  ]) assert.ok(!keep(zen, t, p), t);
});

const a9 = require('../profiles/hisense-a9-8gb-256gb.json');

test('Hisense A9 (8GB/256GB) keeps the 256GB phone and drops the 128GB model, TVs and broken units', () => {
  for (const [t, p] of [
    ['Hisense A9 E-Ink Smartphone 8GB RAM 256GB', 250],
    ['Brand New - Hisense A9 E-Ink Smartphone - 8GB RAM - 256GB ROM', 355],
  ]) assert.ok(keep(a9, t, p), t);
  for (const [t, p] of [
    ['Hisense A9 E-Ink Smartphone 6GB RAM 128GB', 281.5],
    ['Hisense A9 E-Ink Smartphone - Nearly BRICKED READ DESCRIPTION', 190],
    ['Hisense 65A9GTUK 65 Inch 4K Ultra HD HDR OLED Smart TV, 120Hz *No Stand*', 599.99],
    ['Hisense A5 E Ink Display 4G LTE Smartphone Reader Unlocked Mobile Phone 64GB', 104.7],
    ['Hisense A9 Case Cover 256GB E-Ink Phone', 15],
  ]) assert.ok(!keep(a9, t, p), t);
});

const pen2 = require('../profiles/lenovo-digital-pen-2.json');

test('Lenovo Digital Pen 2 keeps real pens by name or part code and drops other Lenovo pens, parts and third-party styluses', () => {
  for (const [t, p] of [
    ['Lenovo Digital Pen 2 4X81H95633', 24.99],
    ['Lenovo GX81J19850 Digital Pen 2 Stylus Pen 17.3', 35.95],
    ['Genuine Lenovo Digital Pen Base 2 ST70S73105 01FR719 brand new with AAA', 18.29],
    ['Lenovo Digital Pen 2 WITH pen holder', 14.99],
    ['Lenovo Digital Pen 2 – Precision Stylus for Lenovo Touchscreen Devices', 34.39],
    ['Lenovo 4X81H95633, Laptop, Lenovo, Grey, Windows 10, FCC Part15 Subpart B ICES00', 46.13],
    ['Lenovo Grey Digital 4096 Pen for Yoga 7 14IAL7, 7 14ARB7, 7 16IAP7 - 5T71E71665', 60],
  ]) assert.ok(keep(pen2, t, p), t);
  for (const [t, p] of [
    ['Lenovo USI Pen 2 Magnetic Digital Stylus Grey', 14.99],
    ['Lenovo Precision Pen 2 4X81H95637 Digital Stylus Pen Genuine New Open Box', 49],
    ['OFFICIAL GENUINE LENOVO DIGITAL PEN 3 ZG38C04479 AES MPP STYLUS GREY 4096', 24.9],
    ['Lenovo Active Pen 2 Stylus Grey with AAAA Battery & USB Pen Holder New', 31.9],
    ['Replacement Nibs for Lenovo Active Pen/Active Pen 2/Digital Pen 2 Stylus', 19.68],
    ['For Lenovo IdeaPad Flex 5 Tablet Digital Pen 2 Stylus Pen Touch Screen', 21.5],
    ['Broonel Black Fine Point Digital Active Stylus For Lenovo Yoga 7 14 2-in-1', 39.18],
    ['Lenovo Yoga Pen 2 with Magnetic Pen Case Cosmic Blue - NEW unused', 30.86],
  ]) assert.ok(!keep(pen2, t, p), t);
});

// Colour e-ink tablets, 10 inch and up: [profile file, titles to keep, titles to drop].
const EINK = [
  ['boox-note-air6-c', [
    ['BOOX Tablet 10.3" Note Air6 C 6GB 64GB E Ink Tablet Color ePaper Digital RRP£549', 465],
    ['BOOX Tablet Note Air 6c 6GB RAM, 64GB Storage, E Ink Color + Folio', 516.7],
  ], [
    ['Onyx - Boox 10.3 Note Air6 C Keyboard Cover Case - Aperol AC-HSV NEW', 145.69],
    ['Case for 10.3" Boox Note Air6 C/Note Air 5 C / 4C, (Cloth Cloth Bark Blue', 47.79],
  ]],
  ['boox-note-air5-c', [
    ['BOOX Note Air5 C 10.3in Tablet 64GB Wi‑Fi ePaper Tablet Black with Case Bundle', 414.7],
    ['Onyx Boox Note Air 5C 10.3" Colour E-Ink Tablet 64GB Bundle + Official Tan Case', 423.88],
  ], [
    ['BOOX Note Air5 C Magnetic Keyboard Cover Folio Case Folding Stand English', 79.99],
    ['BOOX Note Air 4C', 435.1],
  ]],
  ['boox-note-air4-c', [
    ['BOOX Note Air 4C', 435.1],
    ['BOOX Air Note 4C 10.3 Tablet eReader with Stylus Pen, Black', 333.1],
    ['BOOX Note Air 4C Tablet and Original BOOX Magnetic case', 465.7],
  ], [
    ['Protective Case for Boox Note Air4 C   (2024)/ Air3 C/ Air3 B/W   (2023)', 10.61],
    ['BOOX Note Air5 C 10.3in Tablet 64GB', 414.7],
  ]],
  ['boox-note-air3-c', [
    ['Onyx Boox Note Air3 C 10.3" Colour E-Ink Tablet', 310],
  ], [
    ['Onyx Boox Note Air3 10.3" E-Ink Tablet', 300],
    ['with Pen Holder e-Reader Cover for Boox GO/Palma/Note Air 3 C/X3 Pro', 6.81],
  ]],
  ['boox-tab-x-c', [
    ['BOOX Tablet Tab X C 13.3" E Ink Tablet Color ePaper 6G 128G E Ink Notebook', 579.99],
  ], [
    ['Boox Tab X 13.3" E-Ink E-Reader 128GB 6GB Ram Android 11 128GB Black', 465.7],
    ['BOOX Tab X C spare InkSpire Active Stylus Magnetic Pen', 37.1],
    ['ONYX BOOX Pogo-Pin Keyboard Cover w/ Trackpad for Note Max & Tab X C', 139.64],
  ]],
  ['boox-tab-ultra-c-pro', [
    ['BOOX Tab Ultra C Pro 10.3in Android Tablet 128GB  with keyboard cover bundle', 516.7],
    ['BOOX Tab C Pro 10.3" ePaper Tablet - With Case & Keyboard - Bundle 599', 555],
  ], [
    ['Onyx Boox Tab Ultra C (Tab10C) Colour E-Ink Tablet Bundle + LAMY EMR Pen + Case', 363.7],
  ]],
  ['boox-tab-ultra-c', [
    ['Onyx Boox Tab Ultra C (Tab10C) Colour E-Ink Tablet Bundle + LAMY EMR Pen + Case', 363.7],
  ], [
    ['BOOX Tab Ultra C Pro 128GB tablet', 423.88],
    ['Onyx Boox Tab Ultra 10.3 E Ink Tablet 4GB RAM 128GB Android 11', 362.68],
  ]],
  ['bigme-b10', [
    ['Bigme B10 Color EPaper Tablet 10.3Inch EInk Display with Stylus, 8GB RAM 256GB Storage', 450],
  ], [
    ['Bigme B1051C 10.3" Colour E-Ink Tablet 6GB/128GB Android 14 Kaleido 3 Global', 297.1],
    ['3 Pack Matte Screen Protector Glass for Bigme B10 10.3" Anti-Glare', 40.79],
  ]],
  ['bigme-b1051c', [
    ['Bigme B1051C 10.3" Colour E-Ink Tablet 6GB/128GB Android 14 Kaleido 3 Global', 297.1],
    ['Bigme B1051C--Ultra-thin Color E ink Tablet with Android 14OS', 420],
  ], [
    ['Bigme B1051 Ultra 10.3  Kaleido 3 Color E-ink tablet Android 14 Stylus Keyboard', 516.7],
    ['Bigme B1051 Black and White E ink Smart Tablet / Ereader', 444],
  ]],
  ['bigme-inknotex-color', [
    ['Bigme inkNoteX Color 10.3 Inch Kaleido 3 Android 13 6+128GB', 400],
  ], [
    ['Bigme inkNote Color 10.3 E-Paper Tablet', 300],
    ['Screen Protector for Bigme inkNote X Color Privacy Filter 4-Way Protection dipos', 51.93],
  ]],
  ['bigme-inknote-color-plus', [
    ['Bigme inkNote Color+ 10.3 Kaleido 3 E-Ink Tablet', 350],
  ], [
    ['Bigme inkNoteX Color 10.3 Inch Kaleido 3', 400],
  ]],
  ['bigme-inknote-color', [
    ['Bigme inkNote Color 10.3 E-Paper Tablet', 300],
  ], [
    ['Bigme inkNote Color+ 10.3 Kaleido 3 E-Ink Tablet', 350],
    ['USB to USB-C Cable Lead For Bigme inkNote Color E-Paper Tablet Fast Charger', 5.79],
  ]],
  ['pocketbook-color-note', [
    ['PocketBook Color Note Stormy Sea (Open Box)', 389],
  ], [
    ['Flexible Soft TPU Clear Case Shock Absorbing For PocketBook Color Note 10.3 Inch', 16.51],
  ]],
  ['pocketbook-inkpad-eo', [
    ['PocketBook InkPad Eo, colour & supports apps!', 300],
  ], [
    ['PocketBook InkPad Color 3 7.8" E-Reader', 220],
    ['Case for PocketBook InkPad Eo 10.3" Shockproof Cover Anti Drop Protective Shell', 27.06],
  ]],
  ['penstar-enote-pro', [
    ['Penstar eNote Pro 10.3" Color E-Ink Paper Tablet', 400],
  ], [
    ['Penstar eNote 2 10.3 Paper Tablet', 300],
    ['MINGFENG Protective case Silicone Cover Fro Penstar eNote/eNote2 10.3 Black', 14.95],
  ]],
  ['reinkstone-r1', [
    ['Reinkstone R1 10.1 Color E-Paper Tablet Android 11', 250],
  ], [
    ['Reinkstone R1 tablet faulty screen', 200],
  ]],
];

for (const [file, kept, dropped] of EINK) {
  const p = require(`../profiles/${file}.json`);
  test(`${p.name} keeps the tablet and drops other models and accessories`, () => {
    assert.equal(p.group, 'eink tablets');
    for (const [t, price] of kept) assert.ok(keep(p, t, price), t);
    for (const [t, price] of dropped) assert.ok(!keep(p, t, price), t);
  });
}

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { installFixtureWorkshops } = require('./fixtures/workshops');
const { installFixtureInventory } = require('./fixtures/inventory');
const store = require('../lib/store');
const {
  buildOrder,
  shippingPrice,
  fallbackPriceBook,
  applyVariantNote,
  applyWorkshopNote,
  applyGiftPacking,
  PRODUCTS,
} = require('../lib/catalog');

const FIXTURES = installFixtureWorkshops();
installFixtureInventory();

test('fixture workshops are built from markdown like the real ones', () => {
  assert.deepEqual(Object.keys(FIXTURES).sort(), [
    'workshop-fixture-few',
    'workshop-fixture-full',
    'workshop-fixture-months',
    'workshop-fixture-pairs',
    'workshop-fixture-single',
  ]);
  assert.equal(PRODUCTS['workshop-fixture-single'].stock, 12);
  assert.equal(PRODUCTS['workshop-fixture-pairs'].stock, 10);
});

test('fallback price book includes every cart product', () => {
  const book = fallbackPriceBook();
  assert.equal(book.fox.price, 220);
  assert.equal(Object.keys(book).length, Object.keys(PRODUCTS).length);
});

test('checkout catalog is built from store markdown', () => {
  assert.equal(PRODUCTS.fox.price, 220);
  assert.equal(PRODUCTS['flower-bag'].name, 'תיק בד לזר פרחים');
  assert.equal(PRODUCTS['flower-bag'].variants['type-1'].price, 240);
  assert.equal(PRODUCTS['gift-card'].variable, true);
  assert.equal(PRODUCTS.scrunchies.variants.large.price, 45);
  assert.equal(PRODUCTS['embroidery-kit-beginners'], undefined);
  assert.equal(PRODUCTS['embroidery-kit-advanced'], undefined);
});

test('generated catalog snapshots stay in sync with each other', () => {
  const apiCatalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'api', 'catalog-data.json'), 'utf8'));
  const dataCatalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '_data', 'catalog.json'), 'utf8'));
  assert.deepEqual(apiCatalog, dataCatalog);
});

test('generated inventory snapshot matches store and workshop markdown', () => {
  const built = store.buildPublicInventoryFromDirs(
    path.join(__dirname, '..', '_store'),
    path.join(__dirname, '..', '_projects')
  );
  const saved = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'api', 'inventory-data.json'), 'utf8'));
  assert.deepEqual(saved.products, built);
  assert.ok(saved.products.fox);
});

test('flower-bag from markdown is chargeable at checkout', () => {
  const order = buildOrder([{ id: 'flower-bag', quantity: 1, variant: 'type-1', price: 1 }], 'pickup');
  assert.equal(order.lines[0].price, 240);
  assert.equal(order.lines[0].description, 'בד פרחוני תכלת אפרסק');
  assert.equal(order.subtotal, 240);
});

test('live sticker sets carry their names, removed and coming-soon sets cannot be ordered', () => {
  const garden = buildOrder([{ id: 'thread-sticker-sets', quantity: 1, variant: 'garden' }], 'pickup');
  assert.equal(garden.lines[0].price, 50);
  assert.equal(garden.lines[0].description, 'סט גינה');
  const mosh = buildOrder([{ id: 'thread-sticker-sets', quantity: 1, variant: 'mosh' }], 'pickup');
  assert.equal(mosh.lines[0].price, 50);
  assert.equal(mosh.lines[0].description, 'סט מוש');
  const removed = buildOrder([{ id: 'thread-sticker-sets', quantity: 1, variant: 'boho' }], 'pickup');
  assert.match(removed.error, /סוג לא תקין/);

  const variant = PRODUCTS['thread-sticker-sets'].variants.garden;
  variant.coming_soon = true;
  try {
    const early = buildOrder([{ id: 'thread-sticker-sets', quantity: 1, variant: 'garden' }], 'pickup');
    assert.match(early.error, /עדיין בדרך/);
  } finally {
    delete variant.coming_soon;
  }
});

test('checkout charges the catalog price, not a client price', () => {
  const order = buildOrder([{ id: 'fox', quantity: 2, price: 1 }], 'pickup');
  assert.equal(order.lines[0].price, 220);
  assert.equal(order.lines[0].description, 'רקמת שועל משמח');
  assert.equal(order.subtotal, 440);
});

test('free shipping is registered mail; courier pays only the ₪15 upgrade', () => {
  const courierFree = buildOrder([{ id: 'fox', quantity: 2 }], 'courier');
  assert.equal(courierFree.subtotal, 440);
  assert.equal(courierFree.shipping, 15);
  assert.equal(courierFree.total, 455);
  assert.equal(courierFree.lines.at(-1).description, 'משלוח - שליח עד הבית');
  assert.equal(courierFree.lines.at(-1).price, 15);

  const registeredFree = buildOrder([{ id: 'fox', quantity: 2 }], 'registered');
  assert.equal(registeredFree.shipping, 0);
  assert.equal(registeredFree.total, 440);

  const registeredPaid = buildOrder([{ id: 'fox', quantity: 1 }], 'registered');
  assert.equal(registeredPaid.subtotal, 220);
  assert.equal(registeredPaid.shipping, 25);

  const courierPaid = buildOrder([{ id: 'fox', quantity: 1 }], 'courier');
  assert.equal(courierPaid.shipping, 40);
});

test('shipping prices match _data/store-cart.yml', () => {
  const yaml = fs.readFileSync(path.join(__dirname, '..', '_data', 'store-cart.yml'), 'utf8');
  const block = (name) => (yaml.match(new RegExp('\\n  ' + name + ':\\n((?:    [^\\n]*\\n)+)')) || [])[1] || '';
  const price = (text) => Number((text.match(/price:\s*(\d+)/) || [])[1]);
  assert.equal(Number((yaml.match(/^\s*free_over:\s*(\d+)/m) || [])[1]), 250);
  assert.equal(price(block('registered')), 25);
  assert.equal(price(block('courier')), 40);
  assert.equal(Number((block('courier').match(/upgrade_over_free:\s*(\d+)/) || [])[1]), 15);
  assert.equal(shippingPrice('courier', 300), 15);
  assert.equal(shippingPrice('courier', 100), 40);
  assert.equal(shippingPrice('registered', 300), 0);
});

test('gift card charges the chosen amount, not a catalog price', () => {
  const order = buildOrder([{ id: 'gift-card', quantity: 1, amount: 180 }], 'pickup');
  assert.equal(order.lines[0].price, 180);
  assert.equal(order.lines[0].description, 'גיפט קארד — ₪180');
  assert.equal(order.subtotal, 180);
  assert.equal(order.total, 180);
});

test('two gift cards with different amounts are separate lines', () => {
  const order = buildOrder(
    [
      { id: 'gift-card', quantity: 1, amount: 100 },
      { id: 'gift-card', quantity: 2, amount: 250 },
    ],
    'pickup'
  );
  assert.equal(order.subtotal, 600);
});

test('gift card amount outside the allowed range is rejected', () => {
  assert.equal(buildOrder([{ id: 'gift-card', quantity: 1, amount: 20 }], 'pickup').error, 'סכום הגיפט קארד לא תקין');
  assert.equal(buildOrder([{ id: 'gift-card', quantity: 1, amount: 5000 }], 'pickup').error, 'סכום הגיפט קארד לא תקין');
  assert.equal(buildOrder([{ id: 'gift-card', quantity: 1 }], 'pickup').error, 'סכום הגיפט קארד לא תקין');
  assert.equal(buildOrder([{ id: 'gift-card', quantity: 1, amount: 100.5 }], 'pickup').error, 'סכום הגיפט קארד לא תקין');
});

test('a spoofed amount on a fixed-price product is ignored', () => {
  const order = buildOrder([{ id: 'fox', quantity: 1, amount: 1 }], 'pickup');
  assert.equal(order.lines[0].price, 220);
  assert.equal(order.subtotal, 220);
});

test('scrunchie variant charges the catalog price, not a client price', () => {
  const order = buildOrder([{ id: 'scrunchies', quantity: 2, variant: 'large', price: 1 }], 'pickup');
  assert.equal(order.lines[0].price, 45);
  assert.equal(order.lines[0].description, "סקראנצ'י לארג'");
  assert.equal(order.lines[0].kind, 'variant');
  assert.equal(order.subtotal, 90);
});

test('regular, large and fancy scrunchies are separate lines', () => {
  const order = buildOrder(
    [
      { id: 'scrunchies', quantity: 1, variant: 'regular' },
      { id: 'scrunchies', quantity: 1, variant: 'large' },
      { id: 'scrunchies', quantity: 1, variant: 'fancy' },
    ],
    'pickup'
  );
  assert.equal(order.subtotal, 30 + 45 + 85);
  assert.deepEqual(
    order.lines.filter((line) => line.kind === 'variant').map((line) => line.price),
    [30, 45, 85]
  );
});

test('unknown or missing scrunchie variant is rejected', () => {
  assert.equal(
    buildOrder([{ id: 'scrunchies', quantity: 1, variant: 'tiny' }], 'pickup').error,
    'סוג לא תקין'
  );
  assert.equal(
    buildOrder([{ id: 'scrunchies', quantity: 1 }], 'pickup').error,
    'סוג לא תקין'
  );
});

test('variant fabric note is appended only to scrunchie lines', () => {
  const order = applyVariantNote(
    buildOrder(
      [
        { id: 'fox', quantity: 1 },
        { id: 'scrunchies', quantity: 1, variant: 'regular' },
        { id: 'hoops', quantity: 1, variant: Object.keys(PRODUCTS.hoops.variants)[0] },
      ],
      'pickup'
    ),
    '  פרחים ורודים  '
  );
  assert.equal(order.lines[0].description, 'רקמת שועל משמח');
  assert.equal(order.lines[1].description, "סקראנצ'י גודל רגיל — דוגמא: פרחים ורודים");
  assert.equal(order.lines[2].description, PRODUCTS.hoops.variants[Object.keys(PRODUCTS.hoops.variants)[0]].name);
});

test('empty variant note is ignored and long notes are trimmed', () => {
  const base = buildOrder([{ id: 'scrunchies', quantity: 1, variant: 'regular' }], 'pickup');
  assert.equal(applyVariantNote(base, '   ').lines[0].description, "סקראנצ'י גודל רגיל");
  const long = applyVariantNote(base, 'א'.repeat(250));
  assert.match(long.lines[0].description, /דוגמא: א{200}$/);
});

test('gift packing marks product lines and optional greeting message', () => {
  const order = applyGiftPacking(
    buildOrder(
      [
        { id: 'fox', quantity: 1 },
        { id: 'scrunchies', quantity: 1, variant: 'regular' },
      ],
      'courier'
    ),
    { packAsGift: true, giftMessage: '  מזל טוב!  ' }
  );
  assert.equal(order.lines[0].description, 'רקמת שועל משמח — אריזה כמתנה — כרטיס ברכה: מזל טוב!');
  assert.equal(
    order.lines[1].description,
    "סקראנצ'י גודל רגיל — אריזה כמתנה — כרטיס ברכה: מזל טוב!"
  );
  assert.equal(order.lines[2].description, 'משלוח - שליח עד הבית');
});

test('gift message without pack flag is ignored; long messages are trimmed', () => {
  const base = buildOrder([{ id: 'fox', quantity: 1 }], 'pickup');
  assert.equal(
    applyGiftPacking(base, { giftMessage: 'מזל טוב' }).lines[0].description,
    'רקמת שועל משמח'
  );
  const packed = applyGiftPacking(base, { packAsGift: '1' });
  assert.equal(packed.lines[0].description, 'רקמת שועל משמח — אריזה כמתנה');
  const long = applyGiftPacking(base, { packAsGift: true, giftMessage: 'ב'.repeat(250) });
  assert.match(long.lines[0].description, /כרטיס ברכה: ב{200}$/);
});

test('generated workshop snapshots stay in sync with each other', () => {
  const apiWorkshops = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'api', 'workshops-data.json'), 'utf8'));
  const dataWorkshops = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', '_data', 'workshops.json'), 'utf8')
  );
  assert.deepEqual(apiWorkshops, dataWorkshops);
});

test('bookable workshops from markdown are in the checkout catalog', () => {
  const workshop = PRODUCTS['workshop-rehovot-22-1'];
  assert.equal(workshop.kind, 'workshop');
  assert.equal(workshop.price, 330);
  assert.equal(workshop.requiresShipping, false);
  assert.match(workshop.name, /סדנת רקמה של שישי בבוקר/);
});

test('private workshop is ₪2800 per session with no place inventory', () => {
  const workshop = PRODUCTS['workshop-private-workshop'];
  assert.equal(workshop.kind, 'workshop');
  assert.equal(workshop.price, 2800);
  assert.equal(workshop.stock, undefined);
  assert.equal(workshop.requiresShipping, false);
  assert.match(workshop.name, /סדנת רקמה פרטית/);
  const two = buildOrder(
    [
      { id: 'workshop-private-workshop', quantity: 1 },
      { id: 'workshop-private-workshop', quantity: 1 },
    ],
    'none'
  );
  assert.equal(two.error, undefined);
  assert.equal(two.total, 5600);
});

test('the open mothers morning is in the cart catalog at ₪330', () => {
  const workshop = PRODUCTS['workshop-mothers-29-01-27'];
  assert.equal(workshop.kind, 'workshop');
  assert.equal(workshop.price, 330);
  assert.match(workshop.name, /בוקר פינוק לאמהות/);
  /* Friday morning: one price for one participant, no pair discount. */
  assert.equal(workshop.variants, undefined);
});

test('a finished morning that is hidden leaves the cart catalog', () => {
  /* Dana's 11.11 morning ran; the page is hidden and must not be sellable. */
  assert.equal(PRODUCTS['workshop-mothers-11-11-2'], undefined);
});

test('a pair pack is ₪600 and uses two workshop places', () => {
  const order = buildOrder([{ id: 'workshop-fixture-pairs', quantity: 1, variant: 'pair' }], 'none');
  assert.equal(order.error, undefined);
  assert.equal(order.total, 600);
  assert.equal(order.lines[0].kind, 'workshop');
  assert.equal(order.lines[0].places, 2);
  assert.equal(order.lines[0].price, 600);
  assert.match(order.lines[0].description, /שתי משתתפות ביחד/);
});

test('two singles cost more than the pair pack', () => {
  const two = buildOrder([{ id: 'workshop-fixture-pairs', quantity: 2, variant: 'one' }], 'none');
  assert.equal(two.total, 660);
  assert.equal(two.lines[0].places, 1);
});

test('a single monthly meeting carries the chosen month on the order line', () => {
  assert.deepEqual(PRODUCTS['workshop-fixture-months'].monthChoice.months.map((m) => m.id), ['2030-01', '2030-02']);
  const order = buildOrder(
    [{ id: 'workshop-fixture-months', quantity: 1, variant: 'single--2030-02' }],
    'none'
  );
  assert.equal(order.error, undefined);
  assert.equal(order.total, 110);
  assert.equal(order.lines[0].price, 110);
  assert.equal(order.lines[0].places, 1);
  assert.match(order.lines[0].description, /פברואר/);

  const missing = buildOrder([{ id: 'workshop-fixture-months', quantity: 1, variant: 'single' }], 'none');
  assert.match(missing.error, /חודש/);

  const unknown = buildOrder(
    [{ id: 'workshop-fixture-months', quantity: 1, variant: 'single--2030-05' }],
    'none'
  );
  assert.equal(unknown.error, 'סוג לא תקין');

  const fivePack = buildOrder([{ id: 'workshop-fixture-months', quantity: 1, variant: 'five' }], 'none');
  assert.equal(fivePack.error, undefined);
  assert.equal(fivePack.total, 500);
  assert.doesNotMatch(fivePack.lines[0].description, /ינואר|פברואר/);
});

test('each meeting month has its own places limit', () => {
  const twoJan = buildOrder(
    [{ id: 'workshop-fixture-months', quantity: 2, variant: 'single--2030-01' }],
    'none'
  );
  assert.match(twoJan.error, /מקומות/);

  const fiveFeb = buildOrder(
    [{ id: 'workshop-fixture-months', quantity: 5, variant: 'single--2030-02' }],
    'none'
  );
  assert.equal(fiveFeb.error, undefined);
  assert.equal(fiveFeb.total, 550);

  const sixFeb = buildOrder(
    [{ id: 'workshop-fixture-months', quantity: 6, variant: 'single--2030-02' }],
    'none'
  );
  assert.match(sixFeb.error, /מקומות/);

  const janAndFeb = buildOrder(
    [
      { id: 'workshop-fixture-months', quantity: 1, variant: 'single--2030-01' },
      { id: 'workshop-fixture-months', quantity: 5, variant: 'single--2030-02' },
    ],
    'none'
  );
  assert.equal(janAndFeb.error, undefined);

  /* The 5-session card is arranged with Bina and is not capped by month spots. */
  const cards = buildOrder(
    [{ id: 'workshop-fixture-months', quantity: 3, variant: 'five' }],
    'none'
  );
  assert.equal(cards.error, undefined);
  assert.equal(cards.total, 1500);
  assert.equal(cards.lines[0].variant, undefined);
});

test('workshop packs count places, not cart units, against spots', () => {
  const nine = buildOrder(
    [
      { id: 'workshop-fixture-pairs', quantity: 4, variant: 'pair' },
      { id: 'workshop-fixture-pairs', quantity: 1, variant: 'one' },
    ],
    'none'
  );
  assert.equal(nine.error, undefined);
  assert.equal(nine.total, 600 * 4 + 330);
  assert.match(
    buildOrder(
      [
        { id: 'workshop-fixture-pairs', quantity: 5, variant: 'pair' },
        { id: 'workshop-fixture-pairs', quantity: 1, variant: 'one' },
      ],
      'none'
    ).error,
    /נשארו 10 מקומות/
  );
});

test('a workshop pack without a chosen variant is rejected', () => {
  assert.equal(buildOrder([{ id: 'workshop-fixture-pairs', quantity: 1 }], 'none').error, 'סוג לא תקין');
});

test('a workshop-only order skips shipping', () => {
  const order = buildOrder([{ id: 'workshop-fixture-single', quantity: 2 }], 'none');
  assert.equal(order.error, undefined);
  assert.equal(order.needsShipping, false);
  assert.equal(order.shipping, 0);
  assert.equal(order.total, 660);
  assert.equal(order.lines.length, 1);
  assert.equal(order.lines[0].kind, 'workshop');
});

test('a mixed cart of a workshop and a shop product still needs shipping', () => {
  const order = buildOrder(
    [
      { id: 'workshop-fixture-single', quantity: 1 },
      { id: 'fox', quantity: 1 },
    ],
    'courier'
  );
  assert.equal(order.needsShipping, true);
  assert.equal(order.shipping, 15);
  assert.equal(order.total, 330 + 220 + 15);
});

test('workshop places are stock: sold out and over-booking are rejected', () => {
  assert.match(
    buildOrder([{ id: 'workshop-fixture-full', quantity: 1 }], 'none').error,
    /אין מקומות פנויים/
  );
  assert.match(
    buildOrder([{ id: 'workshop-fixture-few', quantity: 4 }], 'none').error,
    /נשארו 3 מקומות/
  );
  const ok = buildOrder([{ id: 'workshop-fixture-few', quantity: 3 }], 'none');
  assert.equal(ok.subtotal, 990);
});

test('shop out_of_stock products cannot be sold', () => {
  const { BUNDLED_INVENTORY } = require('../lib/catalog/load');
  const prev = BUNDLED_INVENTORY.yam;
  BUNDLED_INVENTORY.yam = { ...prev, outOfStock: true, stock: 0 };
  try {
    assert.match(buildOrder([{ id: 'yam', quantity: 1 }], 'pickup').error, /אין מספיק מלאי/);
  } finally {
    BUNDLED_INVENTORY.yam = prev;
  }
});

test('preorder products can be sold when out of stock', () => {
  const { BUNDLED_INVENTORY } = require('../lib/catalog/load');
  const prev = BUNDLED_INVENTORY.yam;
  assert.ok(prev);
  BUNDLED_INVENTORY.yam = { ...prev, outOfStock: true, stock: 0, preorder: true };
  try {
    const order = buildOrder([{ id: 'yam', quantity: 1 }], 'pickup');
    assert.equal(order.error, undefined);
    assert.equal(order.lines[0].id, 'yam');
    assert.equal(order.subtotal, 300);
  } finally {
    BUNDLED_INVENTORY.yam = prev;
  }
});

test('preorder on a single variant allows that type when stock is zero', () => {
  const { BUNDLED_INVENTORY, PRODUCTS } = require('../lib/catalog/load');
  const prevInv = BUNDLED_INVENTORY.scissors;
  const prevProduct = PRODUCTS.scissors;
  assert.ok(prevInv && prevProduct && prevProduct.variants);
  BUNDLED_INVENTORY.scissors = {
    ...prevInv,
    variants: {
      ...(prevInv.variants || {}),
      singer: { stock: 0, preorder: true },
      'type-3': { stock: 2 },
    },
  };
  PRODUCTS.scissors = {
    ...prevProduct,
    variants: {
      ...prevProduct.variants,
      singer: { ...prevProduct.variants.singer, stock: 0, preorder: true },
      'type-3': { ...prevProduct.variants['type-3'], stock: 2 },
    },
  };
  try {
    const blocked = buildOrder([{ id: 'scissors', variant: 'type-3', quantity: 3 }], 'pickup');
    assert.match(blocked.error, /מלאי/);

    const order = buildOrder([{ id: 'scissors', variant: 'singer', quantity: 2 }], 'pickup');
    assert.equal(order.error, undefined);
    assert.equal(order.lines[0].variant, 'singer');
    assert.equal(order.subtotal, 160);
  } finally {
    BUNDLED_INVENTORY.scissors = prevInv;
    PRODUCTS.scissors = prevProduct;
  }
});

test('participant names are appended only to workshop lines', () => {
  const order = applyWorkshopNote(
    buildOrder(
      [
        { id: 'fox', quantity: 1 },
        { id: 'workshop-fixture-single', quantity: 2 },
      ],
      'pickup'
    ),
    '  נועה כהן, מיכל לוי  '
  );
  assert.equal(order.lines[0].description, 'רקמת שועל משמח');
  assert.match(order.lines[1].description, /משתתפות: נועה כהן, מיכל לוי$/);
});

test('every visible workshop is in the cart at the page price', () => {
  const store = require('../lib/store');
  const { installFixtureWorkshops } = require('./fixtures/workshops');
  const dir = path.join(__dirname, '..', '_projects');
  const files = fs.readdirSync(dir).filter((name) => name.endsWith('.md'));
  const visible = [];
  const external = [];
  const hidden = [];
  files.forEach((name) => {
    const raw = fs.readFileSync(path.join(dir, name), 'utf8');
    const page = store.parseWorkshopPage(store.workshopSlug(name), raw);
    if (!page) return;
    if (page.hide) hidden.push({ page, raw });
    else if (page.form_url && !(page.price > 0)) external.push({ page, raw });
    else visible.push({ page, raw });
  });
  assert.ok(visible.length >= 9, 'expected the current open workshops to stay listed');
  assert.ok(hidden.length >= 1);
  /* The shop currently has no external-registration workshop, so this group
   * may be empty; when it is not, the loop below still checks its rules. */
  visible.forEach(({ page, raw }) => {
    const row = PRODUCTS[page.id];
    assert.ok(row, `${page.slug} should be in the cart catalog`);
    assert.equal(row.kind, 'workshop');
    assert.equal(row.price, page.price);
    assert.equal(row.stock ?? null, page.stock ?? null);
    const bodyPrice = store.workshopBodyPrice(raw);
    // Mothers embroidery courses show price in the page head from cart_price;
    // the details block omits **מחיר:** so it is not repeated three times.
    const mothersEmbroidery =
      /category:\s*mothers\b/.test(raw) &&
      /title:\s*.*(?:רקמה|רוקמות)/.test(raw);
    if (mothersEmbroidery) {
      assert.ok(row.price > 0, `${page.slug} should have a cart price`);
    } else {
      assert.ok(bodyPrice > 0, `${page.slug} should list a מחיר on the page`);
      assert.equal(row.price, bodyPrice, `${page.slug} cart price should match the page`);
    }
  });
  external.forEach(({ page, raw }) => {
    assert.equal(PRODUCTS[page.id], undefined, `${page.slug} registers externally and should stay out of the cart`);
    assert.ok(page.form_url, `${page.slug} should have an external registration link`);
    const mothersEmbroidery =
      /category:\s*mothers\b/.test(raw) &&
      /title:\s*.*(?:רקמה|רוקמות)/.test(raw);
    if (!mothersEmbroidery) {
      assert.ok(store.workshopBodyPrice(raw) > 0, `${page.slug} should still list a מחיר on the page`);
    }
  });
  hidden.forEach(({ page }) => {
    assert.equal(PRODUCTS[page.id], undefined, `${page.slug} is hidden and should stay out of the cart`);
  });
});

test('gift packing skips workshop lines', () => {
  const order = applyGiftPacking(
    buildOrder(
      [
        { id: 'fox', quantity: 1 },
        { id: 'workshop-fixture-single', quantity: 1 },
      ],
      'pickup'
    ),
    { packAsGift: true, giftMessage: 'מזל טוב' }
  );
  assert.equal(order.lines[0].description, 'רקמת שועל משמח — אריזה כמתנה — כרטיס ברכה: מזל טוב');
  assert.equal(order.lines[1].kind, 'workshop');
  assert.doesNotMatch(order.lines[1].description, /אריזה כמתנה/);
});

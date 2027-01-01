/**
 * Turn a browser cart into priced lines. Prices, variants, and stock come
 * from the loaded catalog, not from the request.
 */

const store = require('../store');
const { PRODUCTS, BUNDLED_INVENTORY } = require('./load');

const SHIPPING = {
  pickup: { name: 'משלוח - איסוף עצמי מרחובות', price: 0 },
  registered: { name: 'משלוח - דואר רשום', price: 25 },
  courier: { name: 'משלוח - שליח עד הבית', price: 40, upgradeOverFree: 15 },
};

/* Free shipping applies to registered mail; above it courier pays only the upgrade. */
const FREE_OVER = 250;

const MAX_QTY = 20;

function isWorkshop(product) {
  return Boolean(product) && product.kind === 'workshop';
}

const HEBREW_MONTHS = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר',
];

function monthLabel(monthId) {
  const parts = String(monthId || '').split('-');
  const index = Number(parts[1]) - 1;
  if (!Number.isInteger(index) || index < 0 || index > 11) return '';
  return `${HEBREW_MONTHS[index]} ${parts[0]}`;
}

/**
 * Workshop pack ids may carry a chosen month as `<variant>--YYYY-MM`
 * (single-session bookings on multi-month workshops). Resolve both forms.
 */
function resolveWorkshopVariant(product, variantId) {
  if (!product || !product.variants) return null;
  const id = String(variantId || '');
  const direct = product.variants[id];
  if (direct && Number(direct.price) > 0) return { key: id, pack: direct, month: null };
  const match = id.match(/^(.+?)--(\d{4})-(0[1-9]|1[0-2])$/);
  if (!match) return null;
  const pack = product.variants[match[1]];
  if (!pack || !(Number(pack.price) > 0)) return null;
  const month = `${match[2]}-${match[3]}`;
  if (product.monthChoice) {
    const months = (product.monthChoice.months || []).map((item) => item && item.id);
    if (months.length && months.indexOf(month) === -1) return null;
  }
  return { key: match[1], pack, month };
}

/** How many participant places one cart unit of this workshop line uses. */
function workshopPlaces(product, variantId) {
  if (!isWorkshop(product)) return 1;
  if (product.variants && variantId) {
    const resolved = resolveWorkshopVariant(product, variantId);
    const n = Number(resolved && resolved.pack.places);
    return Number.isInteger(n) && n > 0 ? n : 1;
  }
  return 1;
}

/**
 * Stock is the number of units in the shop and the number of places in a
 * workshop, so one check covers both — it just has to say it in the right words.
 */
function stockError(product, wanted) {
  const workshop = isWorkshop(product);
  /* Preorder shop products stay buyable at stock 0 — the studio will fulfill later. */
  if (product.preorder && !workshop) return null;
  if (product.outOfStock || product.stock === 0) {
    return workshop
      ? `אין מקומות פנויים ל${product.name}`
      : `אין מספיק מלאי עבור ${product.name}`;
  }
  if (!Number.isInteger(product.stock)) return null;
  if (wanted > product.stock) {
    return workshop
      ? `נשארו ${product.stock} מקומות ל${product.name}`
      : `אין מספיק מלאי עבור ${product.name}`;
  }
  return null;
}

function variantStockOf(product, variantId, inv) {
  const live = inv && inv.variants && inv.variants[variantId];
  if (live && Number.isInteger(live.stock)) return live.stock;
  const row = product && product.variants && product.variants[variantId];
  if (row && Number.isInteger(row.stock)) return row.stock;
  return null;
}

function productTracksVariantStock(product, inv) {
  if (store.variantsTrackStock(product && product.variants)) return true;
  return Boolean(inv && inv.variants && store.variantsTrackStock(inv.variants));
}

function shippingPrice(method, subtotal) {
  const ship = SHIPPING[method];
  if (!ship) return null;
  if (FREE_OVER && Number(subtotal) >= FREE_OVER) return Number(ship.upgradeOverFree) || 0;
  return ship.price;
}

function buildOrder(rawItems, shippingMethod) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'הסל ריק' };
  }

  const lines = [];
  const wantedById = new Map();
  const monthWanted = new Map();
  let subtotal = 0;
  let needsShipping = false;

  for (const raw of rawItems) {
    const id = raw && raw.id;
    const product = PRODUCTS[id];
    if (!product) {
      return { error: 'מוצר לא מוכר בסל' };
    }
    if (!isWorkshop(product) && product.variants && raw.variant) {
      const earlyVariant = product.variants[raw.variant];
      if (earlyVariant && (earlyVariant.coming_soon || earlyVariant.comingSoon)) {
        return { error: `הסט ${earlyVariant.name} עדיין בדרך` };
      }
    }
    const quantity = Number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) {
      return { error: 'כמות לא תקינה' };
    }

    /* Stock is per product, or per type when types track their own quantity.
       Workshop packs count by places, not cart units. */
    let places = 1;
    let pack = null;
    let chosenMonth = null;
    let untracked = false;
    if (isWorkshop(product) && product.variants) {
      const resolved = resolveWorkshopVariant(product, raw.variant);
      if (!resolved) return { error: 'סוג לא תקין' };
      pack = resolved.pack;
      chosenMonth = resolved.month;
      if (product.monthChoice && resolved.key === product.monthChoice.variant && !chosenMonth) {
        return { error: 'יש לבחור חודש למפגש' };
      }
      /* Multi-month workshops track each meeting separately; packs without a
         chosen month (a 5-session card) are arranged with Bina by hand. */
      if (product.monthChoice && resolved.key !== product.monthChoice.variant) untracked = true;
      places = workshopPlaces(product, raw.variant);
      if (chosenMonth) {
        const monthRow = (product.monthChoice.months || []).find((month) => month && month.id === chosenMonth);
        if (!monthRow) return { error: 'סוג לא תקין' };
        if (Number.isInteger(monthRow.spots)) {
          const monthKey = `${id}::${chosenMonth}`;
          const wantedMonth = (monthWanted.get(monthKey) || 0) + places * quantity;
          monthWanted.set(monthKey, wantedMonth);
          if (wantedMonth > monthRow.spots) {
            const label = `${product.name} — ${monthRow.name || monthRow.id}`;
            return {
              error:
                monthRow.spots === 0
                  ? `אין מקומות פנויים ל${label}`
                  : `נשארו ${monthRow.spots} מקומות ל${label}`,
            };
          }
        }
      }
    }
    const inv = BUNDLED_INVENTORY[id] || {};
    const perVariant = !isWorkshop(product) && product.variants && productTracksVariantStock(product, inv);
    const stockKey = perVariant ? `${id}::${raw.variant || ''}` : id;
    const wanted = (wantedById.get(stockKey) || 0) + places * quantity;
    if (!untracked) wantedById.set(stockKey, wanted);

    let liveStock;
    let liveName = product.name;
    let livePreorder = false;
    if (perVariant) {
      liveStock = variantStockOf(product, raw.variant, inv);
      const variant = product.variants[raw.variant];
      if (variant && variant.name) liveName = variant.name;
      const invVariant = inv.variants && inv.variants[raw.variant];
      livePreorder =
        Boolean(inv.preorder) ||
        Boolean(product.preorder) ||
        Boolean(variant && variant.preorder) ||
        Boolean(invVariant && invVariant.preorder);
    } else {
      liveStock = Number.isInteger(inv.stock) ? inv.stock : product.stock;
      livePreorder = Boolean(inv.preorder) || Boolean(product.preorder);
    }
    const liveProduct = {
      ...product,
      name: liveName,
      stock: liveStock,
      outOfStock: perVariant
        ? liveStock === 0
        : Boolean(inv.outOfStock) || liveStock === 0,
      preorder: livePreorder,
    };
    const soldOut = untracked ? null : stockError(liveProduct, wanted);
    if (soldOut) {
      return { error: soldOut };
    }
    if (product.requiresShipping) needsShipping = true;

    let price = product.price;
    let description = product.name;
    let kind = isWorkshop(product) ? 'workshop' : undefined;
    if (product.variable) {
      const amount = Number(raw.amount);
      if (!Number.isInteger(amount) || amount < product.minPrice || amount > product.maxPrice) {
        return { error: 'סכום הגיפט קארד לא תקין' };
      }
      price = amount;
      description = `${product.name} — ₪${amount}`;
    } else if (isWorkshop(product) && product.variants) {
      price = Number(pack.price);
      const label = chosenMonth ? monthLabel(chosenMonth) : '';
      description = `${product.name} — ${pack.name}${label ? ` · ${label}` : ''}`;
      kind = 'workshop';
    } else if (product.variants) {
      const variant = product.variants[raw.variant];
      if (!variant || !(Number(variant.price) > 0)) {
        return { error: 'סוג לא תקין' };
      }
      if (variant.coming_soon || variant.comingSoon) {
        return { error: `הסט ${variant.name} עדיין בדרך` };
      }
      price = Number(variant.price);
      description = variant.name;
      kind = 'variant';
    }

    subtotal += price * quantity;
    const line = {
      id,
      description,
      quantity,
      price,
      currency: 'ILS',
    };
    if (kind) line.kind = kind;
    if (kind === 'variant' && raw.variant) line.variant = raw.variant;
    if (isWorkshop(product) && chosenMonth) line.variant = raw.variant;
    if (isWorkshop(product)) line.places = places;
    if (Array.isArray(product.categories) && product.categories.length) {
      line.categories = product.categories.slice();
      line.category = product.categories[0];
    } else if (product.category) {
      line.category = product.category;
    }
    lines.push(line);
  }

  /* Workshop-only orders have nothing to ship, so no method is asked for. */
  if (!needsShipping) {
    return { lines, subtotal, shipping: 0, total: subtotal, needsShipping };
  }

  const shipCost = shippingPrice(shippingMethod, subtotal);
  if (shipCost == null) {
    return { error: 'שיטת משלוח לא תקינה' };
  }

  const ship = SHIPPING[shippingMethod];
  lines.push({
    description: ship.name,
    quantity: 1,
    price: shipCost,
    currency: 'ILS',
  });

  const total = subtotal + shipCost;
  return { lines, subtotal, shipping: shipCost, total, needsShipping };
}

function applyVariantNote(order, note) {
  const clean = String(note || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  if (!order || order.error || !clean) return order;
  return {
    ...order,
    lines: (order.lines || []).map((line) =>
      line.id === 'scrunchies'
        ? { ...line, description: `${line.description} — דוגמא: ${clean}` }
        : line
    ),
  };
}

/** Who is coming — the workshop equivalent of the scrunchie fabric note. */
function applyWorkshopNote(order, note) {
  const clean = String(note || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  if (!order || order.error || !clean) return order;
  return {
    ...order,
    lines: (order.lines || []).map((line) =>
      line.kind === 'workshop'
        ? { ...line, description: `${line.description} — משתתפות: ${clean}` }
        : line
    ),
  };
}

function isShippingLine(line) {
  return String((line && line.description) || '').startsWith('משלוח');
}

/**
 * Mark product lines as gift wrapping when checkout requests pack-as-gift.
 * Greeting text is optional and only applied when packing is requested.
 */
function applyGiftPacking(order, opts) {
  if (!order || order.error) return order;
  const pack =
    opts &&
    (opts.packAsGift === true || opts.packAsGift === '1' || opts.packAsGift === 1);
  if (!pack) return order;

  const message = String((opts && opts.giftMessage) || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  let suffix = ' — אריזה כמתנה';
  if (message) suffix += ` — כרטיס ברכה: ${message}`;

  return {
    ...order,
    lines: (order.lines || []).map((line) =>
      isShippingLine(line) || line.kind === 'workshop'
        ? line
        : { ...line, description: `${line.description}${suffix}` }
    ),
  };
}

module.exports = {
  SHIPPING,
  shippingPrice,
  workshopPlaces,
  buildOrder,
  applyVariantNote,
  applyWorkshopNote,
  applyGiftPacking,
};

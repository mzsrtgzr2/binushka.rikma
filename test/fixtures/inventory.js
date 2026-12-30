const { BUNDLED_INVENTORY, PRODUCTS } = require('../../lib/catalog/load');

/*
 * Live stock changes with every paid order and admin edit, so checkout-rule
 * tests must not depend on today's numbers in _store. Pin every shop product
 * (and every variant) to "in stock, not limited" unless the test sets its own
 * BUNDLED_INVENTORY row. Workshops keep their fixture pages' stock.
 */
function installFixtureInventory() {
  for (const [slug, product] of Object.entries(PRODUCTS)) {
    if (!product || product.kind === 'workshop') continue;
    const row = { stock: 999, outOfStock: false, limitedStock: false };
    if (product.variants && Object.keys(product.variants).length) {
      row.stock = null;
      row.variants = {};
      for (const id of Object.keys(product.variants)) row.variants[id] = { stock: 999 };
    }
    BUNDLED_INVENTORY[slug] = row;
  }
  return BUNDLED_INVENTORY;
}

module.exports = { installFixtureInventory };

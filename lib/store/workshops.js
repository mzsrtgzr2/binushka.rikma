/**
 * Workshop pages under `_projects`, as the cart reads them.
 *
 * The backoffice editor lives in `lib/admin/workshops.mjs`. This module is the
 * shared parse so a saved page and a checkout line cannot disagree on price
 * or places.
 */

const { WORKSHOP_PREFIX } = require('./constants');
const {
  splitFrontMatter,
  yamlValue,
  yamlNumber,
  setYamlBool,
  setYamlScalar,
  stripYamlKeyBlock,
  formatYamlScalar,
  unquote,
  yamlStock,
} = require('./yaml');
const { parseVariantsYaml } = require('./variants');
const { readMarkdownDir } = require('./files');

/**
 * Same slug Jekyll sets on a collection document: the `YYYY-MM-DD-` prefix is
 * dropped when it is followed by a title, matching DATE_FILENAME_MATCHER.
 */
function workshopSlug(filename) {
  return String(filename || '')
    .replace(/\.md$/, '')
    .replace(/^\d{2,4}-\d{1,2}-\d{1,2}-/, '');
}

function workshopId(slug) {
  return `${WORKSHOP_PREFIX}${slug}`;
}

/** First shekel amount on the workshop page (`**מחיר:** 330 …`). */
function workshopBodyPrice(body) {
  const match = String(body || '').match(/\*\*מחיר:\*\*\s*(\d+)/);
  const n = match ? Number(match[1]) : 0;
  return n > 0 ? n : 0;
}

/**
 * A workshop is bookable once it has a price. `cart_price` wins; a visible
 * page can also use the **מחיר:** line so a listed workshop cannot disappear
 * from the cart. External registration (`form_url` without `cart_price`) and
 * hidden past events keep the old `form_url` button and stay out of the cart.
 */
function parseWorkshopPage(slug, raw) {
  const parts = splitFrontMatter(raw);
  if (!parts) return null;
  const yaml = parts.yaml;
  const title = String(yamlValue(yaml, 'title') || slug).trim();
  const subtitle = String(yamlValue(yaml, 'subtitle') || '').trim();
  const registrationFull = yamlValue(yaml, 'registration_full') === true;
  const hide = yamlValue(yaml, 'hide') === true;
  const monthChoice = parseMonthChoice(yaml);
  let spots = yamlStock(yaml, 'spots', 'stock');
  if (monthChoice && monthChoice.months.every((month) => Number.isInteger(month.spots))) {
    spots = monthChoice.months.reduce((sum, month) => sum + month.spots, 0);
  }
  const stock = registrationFull ? 0 : spots;
  const variants = workshopPacks(yaml);
  const listed = yamlNumber(yaml, 'cart_price');
  const formUrl = unquote(yamlValue(yaml, 'form_url'));
  // External registration (`form_url` without `cart_price`) must not enter the
  // cart just because the page body lists a shekel price.
  const price = listed > 0 ? listed : hide || formUrl ? 0 : workshopBodyPrice(parts.body);
  return {
    slug,
    id: workshopId(slug),
    title,
    subtitle,
    image: unquote(yamlValue(yaml, 'image')),
    price,
    spots,
    stock,
    variants,
    registration_full: registrationFull,
    registration_not_open: yamlValue(yaml, 'registration_not_open') === true,
    hide,
    form_url: formUrl,
    date: String(yamlValue(yaml, 'date') || '').trim(),
    month_choice: monthChoice,
  };
}

/**
 * Optional month picker for a single-session pack:
 * month_choice:
 *   variant: pack-2
 *   months:
 *     - id: "2027-01"
 *       name: ינואר
 *       date: שלישי 5.1
 */
function parseMonthChoice(yaml) {
  const lines = String(yaml || '').split(/\r?\n/);
  const start = lines.findIndex((line) => /^month_choice:\s*$/.test(line));
  if (start < 0) return null;
  let variant = '';
  const months = [];
  let current = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\S/.test(line)) break;
    const trimmed = line.trim();
    if (!trimmed || /^months:\s*$/.test(trimmed)) continue;
    if (/^variant:/.test(trimmed)) {
      variant = unquote(trimmed.replace(/^variant:\s*/, ''));
      continue;
    }
    if (/^-\s+id:/.test(trimmed)) {
      current = { id: unquote(trimmed.replace(/^-\s+id:\s*/, '')) };
      months.push(current);
      continue;
    }
    if (/^spots:/.test(trimmed)) {
      if (current) {
        const rawSpots = unquote(trimmed.replace(/^spots:\s*/, ''));
        if (/^\d+$/.test(rawSpots)) current.spots = Number(rawSpots);
      }
      continue;
    }
    const m = trimmed.match(/^(name|date):\s*(.*)$/);
    if (m && current) current[m[1]] = unquote(m[2]);
  }
  const clean = months
    .filter((month) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month.id) && month.name)
    .map((month) => {
      const row = { id: month.id, name: month.name, date: month.date || '' };
      if (Number.isInteger(month.spots)) row.spots = month.spots;
      return row;
    });
  if (!variant || !clean.length) return null;
  return { variant, months: clean };
}

function setMonthChoiceBlock(yaml, monthChoice) {
  const next = stripYamlKeyBlock(yaml, 'month_choice').replace(/\s+$/, '');
  const lines = ['month_choice:', `  variant: ${formatYamlScalar(monthChoice.variant)}`, '  months:'];
  monthChoice.months.forEach((month) => {
    lines.push(`    - id: ${JSON.stringify(month.id)}`);
    lines.push(`      name: ${formatYamlScalar(month.name)}`);
    if (month.date) lines.push(`      date: ${formatYamlScalar(month.date)}`);
    if (Number.isInteger(month.spots)) lines.push(`      spots: ${month.spots}`);
  });
  return `${next}\n${lines.join('\n')}\n`;
}

/**
 * Optional packs on a workshop: one price for one place, another for two
 * together, and so on. `places` is how many spots that pack uses.
 */
function workshopPacks(yaml) {
  const raw = parseVariantsYaml(yaml);
  const out = {};
  Object.keys(raw || {}).forEach((id) => {
    const price = Number(raw[id].price);
    if (!(price > 0)) return;
    const places = Number(raw[id].places);
    out[id] = {
      name: String(raw[id].name || id).trim() || id,
      price,
      places: Number.isInteger(places) && places > 0 ? places : 1,
    };
  });
  return Object.keys(out).length ? out : undefined;
}

/** Two workshops often share a title, so the date subtitle goes on the invoice line. */
function workshopName(page) {
  if (!page) return '';
  return page.subtitle ? `${page.title} — ${page.subtitle}` : page.title;
}

function applyWorkshopStock(raw, { spots, registration_full, hide }) {
  const parts = splitFrontMatter(raw);
  if (!parts) return raw;
  let yaml = parts.yaml;
  if (spots == null) yaml = setYamlScalar(yaml, 'spots', '');
  else yaml = setYamlScalar(yaml, 'spots', Number(spots));
  yaml = setYamlBool(yaml, 'registration_full', Boolean(registration_full) || spots === 0);
  if (hide !== undefined) yaml = setYamlBool(yaml, 'hide', Boolean(hide));
  const nl = parts.newline || '\n';
  const bodyOut = parts.body.startsWith('\n') || parts.body.startsWith('\r') ? parts.body : `\n${parts.body}`;
  return `---${nl}${yaml.replace(/\s+$/, '')}${nl}---${nl}${bodyOut.replace(/^\r?\n/, '\n')}`;
}

function decrementWorkshopPage(raw, slug, quantity, variant) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1) return null;
  const page = parseWorkshopPage(slug, raw);
  if (!page) return null;
  if (page.month_choice && page.month_choice.months.every((month) => Number.isInteger(month.spots))) {
    const match = String(variant || '').match(/--(\d{4}-(0[1-9]|1[0-2]))$/);
    if (!match) return null;
    const months = page.month_choice.months.map((month) => ({ ...month }));
    const row = months.find((month) => month.id === match[1]);
    if (!row || !(row.spots > 0)) return null;
    row.spots = Math.max(0, row.spots - qty);
    const parts = splitFrontMatter(raw);
    if (!parts) return null;
    const yaml = setMonthChoiceBlock(parts.yaml, { ...page.month_choice, months });
    const nl = parts.newline || '\n';
    const bodyOut = parts.body.startsWith('\n') || parts.body.startsWith('\r') ? parts.body : `\n${parts.body}`;
    return `---${nl}${yaml.replace(/\s+$/, '')}${nl}---${nl}${bodyOut.replace(/^\r?\n/, '\n')}`;
  }
  if (page.spots == null) return null;
  const nextSpots = Math.max(0, Number(page.spots) - qty);
  if (nextSpots === page.spots) return null;
  return applyWorkshopStock(raw, { spots: nextSpots, registration_full: nextSpots === 0 });
}

/**
 * Packs are optional bulk prices on top of the per-participant `cart_price`.
 * The catalog price must stay that unit price — not the cheapest pack — so
 * "חוסכות ₪…" and checkout compare against the real single fare. The page
 * headline "מ־₪…" is display-only and shows the lowest pack÷places rate.
 * When only a multi-place pack is configured, shoppers still need a one-place
 * option.
 */
function withSinglePlacePack(variants, unitPrice) {
  if (!variants || !(unitPrice > 0)) return variants;
  const hasSingle = Object.keys(variants).some((id) => Number(variants[id].places) === 1);
  if (hasSingle) return variants;
  const id = variants.one ? 'single' : 'one';
  return {
    [id]: { name: 'משתתפת אחת', price: unitPrice, places: 1 },
    ...variants,
  };
}

function workshopCatalogRow(page) {
  if (!page || page.hide || page.registration_not_open) return null;
  const price = Number(page.price);
  if (!(price > 0)) return null;
  const rawVariants = page.variants && Object.keys(page.variants).length ? page.variants : null;
  const variants = rawVariants ? withSinglePlacePack(rawVariants, price) : null;
  const row = {
    name: workshopName(page),
    price,
    kind: 'workshop',
    shipping: false,
  };
  if (page.stock != null) row.stock = page.stock;
  if (variants) row.variants = variants;
  if (page.month_choice && page.variants && page.variants[page.month_choice.variant]) {
    row.monthChoice = page.month_choice;
  }
  return row;
}

function buildWorkshopCatalogFromRaw(rawBySlug) {
  const catalog = {};
  Object.keys(rawBySlug || {})
    .sort()
    .forEach((slug) => {
      const row = workshopCatalogRow(parseWorkshopPage(slug, rawBySlug[slug]));
      if (row) catalog[workshopId(slug)] = row;
    });
  return catalog;
}

function buildWorkshopCatalogFromDir(dir) {
  return buildWorkshopCatalogFromRaw(readMarkdownDir(dir, workshopSlug));
}

module.exports = {
  workshopSlug,
  workshopId,
  workshopName,
  parseWorkshopPage,
  workshopBodyPrice,
  workshopPacks,
  withSinglePlacePack,
  applyWorkshopStock,
  decrementWorkshopPage,
  workshopCatalogRow,
  buildWorkshopCatalogFromRaw,
  buildWorkshopCatalogFromDir,
};

// One-off: creates the three Sheepdog products with monthly and yearly GBP prices in Stripe
// (yearly = 10 x monthly, so two months free),
// plus the billing portal settings. Safe to run again: it skips what exists.
// Usage: STRIPE_SECRET_KEY=sk_test_... SITE_URL=https://your-site [TAX_CODE=txcd_...] node scripts/stripe-setup.mjs
const KEY = process.env.STRIPE_SECRET_KEY;
if (!KEY) { console.error('Set STRIPE_SECRET_KEY (use a test key first).'); process.exit(1); }
// Optional: the live site's address, so the billing portal links to the terms and privacy pages.
const SITE = (process.env.SITE_URL ?? '').replace(/\/$/, '');
// Optional: a Stripe product tax code (txcd_...), so Stripe Tax can watch your sales against
// VAT thresholds. Choose it yourself from https://docs.stripe.com/tax/tax-codes; it's a tax decision.
const TAX_CODE = process.env.TAX_CODE ?? '';

const api = async (method, path, params) => {
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const r = await fetch(`https://api.stripe.com/v1/${path}${method === 'GET' && body ? '?' + body : ''}`, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'GET' ? undefined : body,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${j.error?.message}`);
  return j;
};

const TIERS = [
  { tier: 1, name: 'Pup', id: 'pup', pence: 2999, desc: 'Basic marketing for small businesses' },
  { tier: 2, name: 'Herder', id: 'herder', pence: 5999, desc: 'Advanced tactics, projects, training and 2 Guide requests a month' },
  { tier: 3, name: 'Top Dog', id: 'topdog', pence: 13999, desc: 'Full-suite marketing support and 6 Guide requests a month' },
];
const PLANS = [{ interval: 'month', suffix: 'monthly', times: 1 }, { interval: 'year', suffix: 'yearly', times: 10 }];

// Existing products, found by listing (search results can lag by a minute,
// which would make a quick re-run create duplicates).
const mine = [];
for (let after = ''; ;) {
  const page = await api('GET', 'products', { limit: '100', ...(after ? { starting_after: after } : {}) });
  mine.push(...page.data.filter((p) => p.metadata?.sheepdog_tier));
  if (!page.has_more) break;
  after = page.data[page.data.length - 1].id;
}

const products = [];
for (const t of TIERS) {
  const found = { data: mine.filter((p) => p.metadata.sheepdog_tier === String(t.tier) && p.active) };
  const product = found.data[0] ?? await api('POST', 'products', {
    name: `Sheepdog Hub · ${t.name}`, description: t.desc,
    'metadata[tier]': String(t.tier), 'metadata[sheepdog_tier]': String(t.tier),
    ...(TAX_CODE ? { tax_code: TAX_CODE } : {}),
  });
  if (TAX_CODE && found.data[0] && found.data[0].tax_code !== TAX_CODE) {
    await api('POST', `products/${product.id}`, { tax_code: TAX_CODE });
    console.log(`✓ ${t.name}: tax code set to ${TAX_CODE}`);
  }
  const entry = { product: product.id, prices: [] };
  for (const p of PLANS) {
    const key = `${t.id}_${p.suffix}`, amount = t.pence * p.times;
    const have = await api('GET', 'prices', { 'lookup_keys[]': key, active: 'true', limit: '1' });
    if (have.data.length) { console.log(`✓ ${key} exists (${have.data[0].id})`); entry.prices.push(have.data[0].id); continue; }
    const price = await api('POST', 'prices', {
      product: product.id, currency: 'gbp', unit_amount: String(amount), 'recurring[interval]': p.interval,
      lookup_key: key, 'metadata[tier]': String(t.tier), tax_behavior: 'inclusive',
    });
    console.log(`+ ${key}: £${(amount / 100).toFixed(2)} a ${p.interval} (${price.id})`);
    entry.prices.push(price.id);
  }
  products.push(entry);
}

// Billing portal: switch between the three plans, update card, cancel at period end, see invoices.
const portal = {
  'business_profile[headline]': 'Manage your Sheepdog Marketing Hub membership',
  ...(SITE ? {
    'business_profile[privacy_policy_url]': `${SITE}/privacy.html`,
    'business_profile[terms_of_service_url]': `${SITE}/terms.html`,
  } : {}),
  'features[payment_method_update][enabled]': 'true',
  'features[invoice_history][enabled]': 'true',
  'features[subscription_cancel][enabled]': 'true',
  'features[subscription_cancel][mode]': 'at_period_end',
  'features[subscription_update][enabled]': 'true',
  'features[subscription_update][proration_behavior]': 'create_prorations',
  'features[subscription_update][default_allowed_updates][0]': 'price',
};
products.forEach((p, i) => {
  portal[`features[subscription_update][products][${i}][product]`] = p.product;
  p.prices.forEach((id, j) => { portal[`features[subscription_update][products][${i}][prices][${j}]`] = id; });
});
const existing = await api('GET', 'billing_portal/configurations', { is_default: 'true', limit: '1' });
if (existing.data.length) {
  await api('POST', `billing_portal/configurations/${existing.data[0].id}`, portal);
  console.log('✓ Billing portal settings updated');
} else {
  await api('POST', 'billing_portal/configurations', portal);
  console.log('+ Billing portal configured');
}

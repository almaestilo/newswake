// Single source of product identity for the smoke test.
// The name is a PLACEHOLDER — change PRODUCT/DOMAIN in one place to rebrand.
module.exports = {
  PRODUCT: 'newswake',
  TAGLINE: 'news momentum & what-changed — outcome tools for AI agents',
  DOMAIN: 'newswake.dev',           // display only; real host is the deploy URL
  FREE_DAILY: 15,                   // free tool calls per caller per day before the wall
  PRICES: { pro: 29, scale: 99 },   // wall tiers (research-backed: middle = the WTP signal)
  // Paste your Stripe Payment Link here (dashboard → Payment Links). Empty = form-only fallback.
  STRIPE_DEPOSIT_URL: process.env.STRIPE_DEPOSIT_URL || '',
  DEPOSIT_AMOUNT: 15,               // refundable reservation deposit, credited to month one
};

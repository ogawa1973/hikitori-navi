import fs from 'node:fs';
import path from 'node:path';
import { buildSummaryDupCounts, isThinRule } from '../src/lib/thinRules.mjs';

const ROOT = process.cwd();
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const items = readJson('src/data/items.json');
const rules = readJson('src/data/municipality_item_rules.json');
const affiliateLinks = readJson('src/data/affiliate_links.json');
const municipalities = readJson('src/data/municipalities.json');

const errors = [];

for (const rule of rules) {
  const label = `${rule.municipalitySlug}/${rule.itemSlug}`;
  if (!rule.id) errors.push(`rule ${label}: id is missing`);
  if ('lastChecked' in rule) errors.push(`rule ${label}: legacy key "lastChecked" remains`);
  if (!rule.lastCheckedAt) errors.push(`rule ${label}: lastCheckedAt is missing`);
  if (rule.officialNote === undefined || rule.officialNote === null) {
    errors.push(`rule ${label}: officialNote is missing`);
  }
}

for (const item of items) {
  if (!item.ctaTitle) errors.push(`item ${item.slug}: ctaTitle is missing`);
  if (!item.ctaDescription) errors.push(`item ${item.slug}: ctaDescription is missing`);
  const cta = affiliateLinks[item.monetizationType];
  if (!cta) {
    errors.push(`item ${item.slug}: monetizationType "${item.monetizationType}" not in affiliate_links.json`);
  } else if (!cta.url) {
    errors.push(`item ${item.slug}: affiliate "${item.monetizationType}" has empty url`);
  }
}

for (const [key, cfg] of Object.entries(affiliateLinks)) {
  if (!cfg.url) errors.push(`affiliate ${key}: url is empty`);
}

const pairs = new Set(rules.map((r) => `${r.municipalitySlug}/${r.itemSlug}`));
if (pairs.size !== rules.length) errors.push('rules: duplicate municipality/item pairs found');
const expected = municipalities.length * items.length;
if (rules.length !== expected) {
  errors.push(`rules: expected ${expected} (${municipalities.length} x ${items.length}), got ${rules.length}`);
}

if (errors.length > 0) {
  console.error(`validate-data: ${errors.length} error(s)`);
  for (const e of errors.slice(0, 50)) console.error(` - ${e}`);
  process.exit(1);
}
const summaryDupCounts = buildSummaryDupCounts(rules);
const thinCount = rules.filter((r) => isThinRule(r, summaryDupCounts)).length;

console.log(
  `validate-data: OK (${rules.length} rules, thin/noindex=${thinCount}, ${items.length} items, ${Object.keys(affiliateLinks).length} affiliate configs)`
);

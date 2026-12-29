import fs from 'node:fs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { buildSummaryDupCounts, isThinRule } from './src/lib/thinRules.mjs';

const site = 'https://hikitori-navi.com';
const rules = JSON.parse(fs.readFileSync('./src/data/municipality_item_rules.json', 'utf8'));
const summaryDupCounts = buildSummaryDupCounts(rules);
const noindexUrls = new Set(
  rules
    .filter((r) => isThinRule(r, summaryDupCounts))
    .map((r) => `${site}/${r.municipalitySlug}/${r.itemSlug}/`)
);

export default defineConfig({
  site,
  output: 'static',
  integrations: [
    sitemap({
      filter: (page) => !noindexUrls.has(page),
    }),
  ],
});

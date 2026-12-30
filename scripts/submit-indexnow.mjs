import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const HOST = 'hikitori-navi.com';
const SITE = `https://${HOST}`;
const KEY = '605cee03d475752a8956a2d27745798f';
const KEY_LOCATION = `${SITE}/${KEY}.txt`;
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const BATCH_SIZE = 10000;

const args = new Set(process.argv.slice(2));
const modeAll = args.has('--all');
const dryRun = args.has('--dry-run');

function readSitemapUrls() {
  const distDir = path.join(process.cwd(), 'dist');
  if (!fs.existsSync(distDir)) {
    throw new Error('dist/ not found. Run "npm run build" before submitting IndexNow.');
  }
  const files = fs
    .readdirSync(distDir)
    .filter((f) => /^sitemap-\d+\.xml$/.test(f))
    .sort();
  if (files.length === 0) {
    throw new Error('No dist/sitemap-*.xml found.');
  }
  const urls = [];
  for (const file of files) {
    const xml = fs.readFileSync(path.join(distDir, file), 'utf8');
    for (const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      urls.push(match[1].trim());
    }
  }
  return [...new Set(urls)];
}

function getChangedFiles() {
  try {
    const out = execSync('git diff --name-only HEAD~1 HEAD', { encoding: 'utf8' });
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function detectChangedUrls() {
  const changed = getChangedFiles();
  if (changed.length === 0) return [];

  const allUrls = readSitemapUrls();
  const allSet = new Set(allUrls);

  // Layout, global styles, config, or core templates affect many pages -> submit full indexable sitemap
  const globalTrigger = changed.some(
    (f) =>
      f.startsWith('src/layouts/') ||
      f.startsWith('src/components/') ||
      f.startsWith('src/styles/') ||
      f === 'src/pages/[city]/[item].astro' ||
      f === 'src/pages/[city]/index.astro' ||
      f === 'src/pages/items/[item].astro' ||
      f === 'astro.config.mjs' ||
      f === 'src/lib/thinRules.mjs'
  );
  if (globalTrigger) {
    return allUrls;
  }

  const urls = new Set();
  const addIfIndexable = (u) => {
    if (allSet.has(u)) urls.add(u);
  };

  for (const file of changed) {
    if (file === 'src/pages/index.astro') addIfIndexable(`${SITE}/`);
    else if (file === 'src/pages/about.astro') addIfIndexable(`${SITE}/about/`);
    else if (file === 'src/pages/cities/index.astro') addIfIndexable(`${SITE}/cities/`);
    else if (file === 'src/pages/items/index.astro') addIfIndexable(`${SITE}/items/`);
    else if (file === 'src/pages/columns/index.astro') addIfIndexable(`${SITE}/columns/`);
    else if (file === 'src/pages/privacy.astro') addIfIndexable(`${SITE}/privacy/`);
    else if (file === 'src/pages/services.astro') addIfIndexable(`${SITE}/services/`);
    else if (file === 'src/pages/contact.astro') addIfIndexable(`${SITE}/contact/`);
  }

  if (changed.includes('src/data/columns.json')) {
    addIfIndexable(`${SITE}/columns/`);
    addIfIndexable(`${SITE}/`);
    try {
      const prevRaw = execSync('git show HEAD~1:src/data/columns.json', { encoding: 'utf8' });
      const prevCols = new Map(JSON.parse(prevRaw).map((c) => [c.slug, JSON.stringify(c)]));
      const currCols = JSON.parse(fs.readFileSync('src/data/columns.json', 'utf8'));
      for (const col of currCols) {
        if (prevCols.get(col.slug) !== JSON.stringify(col)) {
          addIfIndexable(`${SITE}/columns/${col.slug}/`);
        }
      }
    } catch {
      for (const u of allUrls) {
        if (u.startsWith(`${SITE}/columns/`)) urls.add(u);
      }
    }
  }

  if (changed.includes('src/data/municipality_item_rules.json')) {
    try {
      const prevRaw = execSync('git show HEAD~1:src/data/municipality_item_rules.json', {
        encoding: 'utf8',
        maxBuffer: 50 * 1024 * 1024,
      });
      const prevRules = new Map(
        JSON.parse(prevRaw).map((r) => [`${r.municipalitySlug}:${r.itemSlug}`, JSON.stringify(r)])
      );
      const currRules = JSON.parse(
        fs.readFileSync('src/data/municipality_item_rules.json', 'utf8')
      );
      for (const r of currRules) {
        const key = `${r.municipalitySlug}:${r.itemSlug}`;
        if (prevRules.get(key) !== JSON.stringify(r)) {
          addIfIndexable(`${SITE}/${r.municipalitySlug}/${r.itemSlug}/`);
          addIfIndexable(`${SITE}/${r.municipalitySlug}/`);
        }
      }
    } catch {
      return allUrls;
    }
  }

  if (
    changed.includes('src/data/dropoff_providers.json') ||
    changed.includes('src/data/items.json') ||
    changed.includes('src/data/municipalities.json') ||
    changed.includes('src/data/item_guides.json') ||
    changed.includes('src/data/affiliate_links.json')
  ) {
    return allUrls;
  }

  return [...urls];
}

async function submitBatch(urlList) {
  const payload = {
    host: HOST,
    key: KEY,
    keyLocation: KEY_LOCATION,
    urlList,
  };

  if (dryRun) {
    console.log(`[dry-run] Would submit ${urlList.length} URL(s) to ${ENDPOINT}`);
    console.log('Sample:', urlList.slice(0, 5));
    return;
  }

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`IndexNow failed (${res.status}): ${body}`);
  }
  console.log(`IndexNow accepted ${urlList.length} URL(s) (HTTP ${res.status})`);
}

async function main() {
  const urls = modeAll ? readSitemapUrls() : detectChangedUrls();
  if (urls.length === 0) {
    console.log('No indexable URLs changed. Skipping IndexNow submission.');
    return;
  }

  console.log(`Preparing IndexNow submission (${modeAll ? 'all' : 'changed'}): ${urls.length} URL(s)`);
  for (let i = 0; i < urls.length; i += BATCH_SIZE) {
    const chunk = urls.slice(i, i + BATCH_SIZE);
    await submitBatch(chunk);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

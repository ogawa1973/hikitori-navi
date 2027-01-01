import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const DEFAULT_SITE = 'sc-domain:hikitori-navi.com';
const DEFAULT_KEY_PATH = path.join(ROOT, 'credentials', 'gcp-sa.json');
const DEFAULT_OUT_DIR = path.join(ROOT, 'analytics-reports');

function printHelp() {
  console.log(`Usage: node scripts/fetch-gsc.mjs [options]

Options:
  --days <N>     集計日数（デフォルト: 14。GSCの反映遅延2日前までを集計）
  --limit <N>    1リクエストあたりの最大取得行数（デフォルト: 5000、最大: 25000）
  --site <URL>   GSCプロパティ（デフォルト: sc-domain:hikitori-navi.com）
  --key <PATH>   サービスアカウントJSONファイルのパス（デフォルト: credentials/gcp-sa.json）
  --out <DIR>    出力先ディレクトリ（デフォルト: analytics-reports）
  -h, --help     ヘルプを表示

Environment variables (optional):
  GCP_SERVICE_ACCOUNT_JSON   サービスアカウントJSON文字列
  GCP_SERVICE_ACCOUNT_PATH   サービスアカウントJSONファイルパス
  GOOGLE_APPLICATION_CREDENTIALS 同上
  GSC_SITE_URL               GSCプロパティURL
`);
}

function parseArgs(argv) {
  const opts = {
    days: 14,
    limit: 5000,
    site: process.env.GSC_SITE_URL || DEFAULT_SITE,
    keyPath:
      process.env.GCP_SERVICE_ACCOUNT_PATH ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      DEFAULT_KEY_PATH,
    outDir: DEFAULT_OUT_DIR,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--days' && argv[i + 1]) {
      opts.days = Math.max(1, Number.parseInt(argv[++i], 10) || 14);
    } else if (arg === '--limit' && argv[i + 1]) {
      opts.limit = Math.min(25000, Math.max(1, Number.parseInt(argv[++i], 10) || 5000));
    } else if (arg === '--site' && argv[i + 1]) {
      opts.site = argv[++i];
    } else if (arg === '--key' && argv[i + 1]) {
      opts.keyPath = path.resolve(ROOT, argv[++i]);
    } else if (arg === '--out' && argv[i + 1]) {
      opts.outDir = path.resolve(ROOT, argv[++i]);
    }
  }
  return opts;
}

function loadServiceAccount(keyPath) {
  if (process.env.GCP_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.GCP_SERVICE_ACCOUNT_JSON);
  }
  if (fs.existsSync(keyPath)) {
    return JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  }
  return null;
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleAccessToken(saJson) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: saJson.client_email,
      scope: 'https://www.googleapis.com/auth/webmasters.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  );
  const signingInput = `${header}.${claim}`;
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(signingInput);
  const signature = sign
    .sign(saJson.private_key, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signingInput}.${signature}`,
    }),
  });
  if (!res.ok) {
    throw new Error(`OAuth token error ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return data.access_token;
}

function dateOffset(daysAgo) {
  const d = new Date(Date.now() - daysAgo * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

async function queryGsc(accessToken, siteUrl, startDate, endDate, dimensions, rowLimit) {
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(
    siteUrl
  )}/searchAnalytics/query`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      startDate,
      endDate,
      dimensions,
      rowLimit,
    }),
  });

  if (!res.ok) {
    throw new Error(`GSC API error (${dimensions.join(',')}) ${res.status}: ${await res.text()}`);
  }
  const json = await res.json();
  return json.rows || [];
}

function fmtPct(v) {
  return `${(v * 100).toFixed(2)}%`;
}

function fmtPos(v) {
  return v.toFixed(2);
}

function buildMarkdownReport({ site, startDate, endDate, byPage, byQuery, byQueryPage }) {
  const totals = byPage.reduce(
    (acc, r) => {
      acc.clicks += r.clicks;
      acc.impressions += r.impressions;
      acc.posWeighted += r.position * r.impressions;
      return acc;
    },
    { clicks: 0, impressions: 0, posWeighted: 0 }
  );
  const avgCtr = totals.impressions > 0 ? totals.clicks / totals.impressions : 0;
  const avgPos = totals.impressions > 0 ? totals.posWeighted / totals.impressions : 0;

  const ctrOpportunities = byPage
    .filter((r) => r.position >= 3 && r.position <= 15 && r.impressions >= 5 && r.ctr < 0.015)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 30);

  const strikingDistance = byPage
    .filter((r) => r.position > 15 && r.position <= 60 && r.impressions >= 5)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 30);

  const lines = [];
  lines.push(`# GSC Search Analytics Report (${startDate} 〜 ${endDate})`);
  lines.push('');
  lines.push(`- プロパティ: \`${site}\``);
  lines.push(`- 合計クリック: **${totals.clicks.toLocaleString()}**`);
  lines.push(`- 合計表示回数: **${totals.impressions.toLocaleString()}**`);
  lines.push(`- 平均CTR: **${fmtPct(avgCtr)}**`);
  lines.push(`- 平均掲載順位: **${fmtPos(avgPos)}**`);
  lines.push(`- 取得行数: ページ=${byPage.length} / クエリ=${byQuery.length} / クエリ×ページ=${byQueryPage.length}`);
  lines.push('');

  lines.push('## 1. CTR改善候補（3〜15位・表示5回以上・CTR 1.5%未満）');
  if (ctrOpportunities.length === 0) {
    lines.push('該当なし');
  } else {
    lines.push('| ページ | クリック | 表示回数 | CTR | 掲載順位 |');
    lines.push('| :--- | ---: | ---: | ---: | ---: |');
    for (const r of ctrOpportunities) {
      lines.push(`| ${r.keys[0]} | ${r.clicks} | ${r.impressions} | ${fmtPct(r.ctr)} | ${fmtPos(r.position)} |`);
    }
  }
  lines.push('');

  lines.push('## 2. 伸びしろページ（15〜60位・表示5回以上）');
  if (strikingDistance.length === 0) {
    lines.push('該当なし');
  } else {
    lines.push('| ページ | クリック | 表示回数 | CTR | 掲載順位 |');
    lines.push('| :--- | ---: | ---: | ---: | ---: |');
    for (const r of strikingDistance) {
      lines.push(`| ${r.keys[0]} | ${r.clicks} | ${r.impressions} | ${fmtPct(r.ctr)} | ${fmtPos(r.position)} |`);
    }
  }
  lines.push('');

  lines.push('## 3. 上位ページ TOP30（クリック→表示順）');
  lines.push('| ページ | クリック | 表示回数 | CTR | 掲載順位 |');
  lines.push('| :--- | ---: | ---: | ---: | ---: |');
  for (const r of byPage.slice(0, 30)) {
    lines.push(`| ${r.keys[0]} | ${r.clicks} | ${r.impressions} | ${fmtPct(r.ctr)} | ${fmtPos(r.position)} |`);
  }
  lines.push('');

  lines.push('## 4. 上位クエリ TOP30（クリック→表示順）');
  lines.push('| クエリ | クリック | 表示回数 | CTR | 掲載順位 |');
  lines.push('| :--- | ---: | ---: | ---: | ---: |');
  for (const r of byQuery.slice(0, 30)) {
    lines.push(`| ${r.keys[0]} | ${r.clicks} | ${r.impressions} | ${fmtPct(r.ctr)} | ${fmtPos(r.position)} |`);
  }
  lines.push('');

  return {
    markdown: lines.join('\n'),
    summary: {
      clicks: totals.clicks,
      impressions: totals.impressions,
      avgCtr: fmtPct(avgCtr),
      avgPos: fmtPos(avgPos),
      ctrOpportunitiesCount: ctrOpportunities.length,
      strikingDistanceCount: strikingDistance.length,
    },
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const saJson = loadServiceAccount(opts.keyPath);
  if (!saJson) {
    console.error(`サービスアカウントJSONが見つかりません: ${opts.keyPath}`);
    console.error('以下のいずれかで認証情報を設定してください:');
    console.error('  1. credentials/gcp-sa.json にサービスアカウントJSONを配置');
    console.error('  2. --key <パス> でJSONファイルを指定');
    console.error('  3. 環境変数 GCP_SERVICE_ACCOUNT_JSON にJSON文字列を設定');
    process.exit(1);
  }

  const endDate = dateOffset(2);
  const startDate = dateOffset(opts.days + 2);
  console.log(`Fetching GSC data for ${opts.site} (${startDate} 〜 ${endDate}, limit=${opts.limit})...`);

  const accessToken = await getGoogleAccessToken(saJson);
  const [byPage, byQuery, byQueryPage] = await Promise.all([
    queryGsc(accessToken, opts.site, startDate, endDate, ['page'], opts.limit),
    queryGsc(accessToken, opts.site, startDate, endDate, ['query'], opts.limit),
    queryGsc(accessToken, opts.site, startDate, endDate, ['query', 'page'], opts.limit),
  ]);

  fs.mkdirSync(opts.outDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const rawPath = path.join(opts.outDir, `gsc-raw-${stamp}.json`);
  const mdPath = path.join(opts.outDir, `gsc-summary-${stamp}.md`);

  fs.writeFileSync(
    rawPath,
    JSON.stringify({ site: opts.site, startDate, endDate, byPage, byQuery, byQueryPage }, null, 2),
    'utf8'
  );

  const { markdown, summary } = buildMarkdownReport({
    site: opts.site,
    startDate,
    endDate,
    byPage,
    byQuery,
    byQueryPage,
  });
  fs.writeFileSync(mdPath, markdown, 'utf8');

  console.log('Done!');
  console.log(`  Clicks: ${summary.clicks}, Impressions: ${summary.impressions}, CTR: ${summary.avgCtr}, AvgPos: ${summary.avgPos}`);
  console.log(`  CTR改善候補: ${summary.ctrOpportunitiesCount}件 / 伸びしろ(15〜60位): ${summary.strikingDistanceCount}件`);
  console.log(`  Raw JSON : ${rawPath}`);
  console.log(`  Summary  : ${mdPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

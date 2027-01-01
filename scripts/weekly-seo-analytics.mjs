import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { callGemini } from './gemini-client.mjs';

const ROOT = process.cwd();
const GCP_SA_RAW = process.env.GCP_SERVICE_ACCOUNT_JSON;
const GA4_PROPERTY_ID = process.env.GA4_PROPERTY_ID;
const GSC_SITE_URL = process.env.GSC_SITE_URL || 'sc-domain:hikitori-navi.com';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_REPOSITORY = process.env.GITHUB_REPOSITORY;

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
      scope: [
        'https://www.googleapis.com/auth/webmasters.readonly',
        'https://www.googleapis.com/auth/analytics.readonly',
      ].join(' '),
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

async function fetchSearchConsole(accessToken) {
  const encodedSite = encodeURIComponent(GSC_SITE_URL);
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;
  const startDate = dateOffset(16);
  const endDate = dateOffset(2);

  const queryRes = async (dimensions) => {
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
        rowLimit: 30,
      }),
    });
    if (!res.ok) {
      return { error: `GSC ${res.status}: ${await res.text()}`, rows: [] };
    }
    const json = await res.json();
    return { rows: json.rows || [] };
  };

  const [byPage, byQuery] = await Promise.all([
    queryRes(['page']),
    queryRes(['query']),
  ]);

  return { startDate, endDate, byPage, byQuery };
}

async function fetchGA4(accessToken) {
  if (!GA4_PROPERTY_ID) {
    return { skipped: true, rows: [], events: [] };
  }
  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${GA4_PROPERTY_ID}:runReport`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  const [pagesRes, eventsRes] = await Promise.all([
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dateRanges: [{ startDate: '14daysAgo', endDate: 'today' }],
        dimensions: [{ name: 'pagePath' }],
        metrics: [
          { name: 'screenPageViews' },
          { name: 'activeUsers' },
          { name: 'userEngagementDuration' },
        ],
        limit: 30,
      }),
    }),
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dateRanges: [{ startDate: '14daysAgo', endDate: 'today' }],
        dimensions: [{ name: 'eventName' }, { name: 'pagePath' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: {
          filter: {
            fieldName: 'eventName',
            inListFilter: {
              values: ['affiliate_cta_click', 'cta_impression', 'outbound_guide_click'],
            },
          },
        },
        orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
        limit: 50,
      }),
    }),
  ]);

  if (!pagesRes.ok) {
    return { error: `GA4 ${pagesRes.status}: ${await pagesRes.text()}`, rows: [], events: [] };
  }
  const pagesJson = await pagesRes.json();
  let events = [];
  if (eventsRes.ok) {
    const eventsJson = await eventsRes.json();
    events = eventsJson.rows || [];
  }
  return { rows: pagesJson.rows || [], events };
}

async function generateAiReport(gsc, ga4) {
  if (!GEMINI_API_KEY) {
    return 'GEMINI_API_KEY が未設定のため、生データのみを出力します。';
  }
  const seoGuidelines = fs.readFileSync(path.join(ROOT, 'SEO_GUIDELINES.md'), 'utf8');
  const prompt = `あなたは「手放すナビ（https://hikitori-navi.com）」のSEO・収益化アナリストです。
以下の Google Search Console および GA4 の直近データをもとに、日本語で簡潔かつ具体的な「今週の改善アクションレポート（Markdown）」を作成してください。

【SEO・品質ガイドライン】
${seoGuidelines}

【Search Console データ (${gsc.startDate} 〜 ${gsc.endDate})】
ページ別: ${JSON.stringify(gsc.byPage).slice(0, 4000)}
クエリ別: ${JSON.stringify(gsc.byQuery).slice(0, 4000)}

【GA4 データ (直近14日：ページ別PV / CTAイベント)】
ページ別PV: ${JSON.stringify(ga4.rows || []).slice(0, 2500)}
CTAクリック・表示イベント (affiliate_cta_click / cta_impression / outbound_guide_click): ${JSON.stringify(ga4.events || []).slice(0, 2500)}

出力フォーマット：
1. 今週のサマリー（データがまだ少ない場合はその旨とインデックス状況）
2. 優先改善ページ TOP3〜5（理由＋具体的なタイトル・FAQ・CTA改善案）
3. 次に狙うべきキーワード／追加コラム・自治体拡大の提案`;

  try {
    const text = await callGemini(GEMINI_API_KEY, prompt, {
      temperature: 0.2,
      jsonMode: false,
    });
    return text || 'レポート生成結果が空でした。';
  } catch (err) {
    return `Gemini API エラー: ${err instanceof Error ? err.message : String(err)}`;
  }
}

async function createGitHubIssue(title, body) {
  if (!GITHUB_TOKEN || !GITHUB_REPOSITORY) {
    console.log('--- ISSUE PREVIEW ---\n', title, '\n', body);
    return;
  }
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title, body }),
  });
  if (!res.ok) {
    console.error('Failed to create issue:', res.status, await res.text());
  }
}

async function main() {
  if (!GCP_SA_RAW) {
    console.log('GCP_SERVICE_ACCOUNT_JSON secret is not configured yet. Skipping.');
    return;
  }
  const saJson = JSON.parse(GCP_SA_RAW);
  const accessToken = await getGoogleAccessToken(saJson);
  const [gsc, ga4] = await Promise.all([
    fetchSearchConsole(accessToken),
    fetchGA4(accessToken),
  ]);

  const report = await generateAiReport(gsc, ga4);
  const today = new Date().toISOString().slice(0, 10);
  await createGitHubIssue(
    `[Weekly SEO & GA4 Report] ${today}`,
    `${report}\n\n---\n*Generated automatically from Search Console (${GSC_SITE_URL}) & GA4 (${GA4_PROPERTY_ID || '未設定'})*`
  );
  console.log('Weekly SEO report published to GitHub Issues.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

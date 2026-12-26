import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_REPOSITORY = process.env.GITHUB_REPOSITORY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

if (!GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY is not set. Exiting.');
  process.exit(1);
}

function setOutput(name, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (outFile) {
    fs.appendFileSync(outFile, `${name}=${value}\n`, 'utf8');
  }
}

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchTextSafe(url) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'hikitori-navi-bot/1.0 (+https://hikitori-navi.com)' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return { ok: false, status: res.status, text: '' };
    const html = await res.text();
    const text = stripHtml(html).slice(0, 12000);
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    return { ok: true, status: res.status, text, hash };
  } catch (err) {
    return { ok: false, status: 0, text: '', error: String(err) };
  }
}

async function callGemini(prompt, { temperature = 0.2, jsonMode = true } = {}) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error ${res.status}: ${errText}`);
  }
  const data = await res.json();
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  return jsonMode ? JSON.parse(raw) : raw;
}

async function createGitHubIssue(title, body) {
  if (!GITHUB_TOKEN || !GITHUB_REPOSITORY) {
    console.warn('GitHub Issue skipped (no token/repo):', title);
    return;
  }
  await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title, body }),
  });
}

async function main() {
  const municipalitiesPath = path.join(ROOT, 'src/data/municipalities.json');
  const columnsPath = path.join(ROOT, 'src/data/columns.json');
  const itemsPath = path.join(ROOT, 'src/data/items.json');
  const snapshotsPath = path.join(ROOT, 'src/data/official_snapshots.json');
  const seoGuidelines = fs.readFileSync(path.join(ROOT, 'SEO_GUIDELINES.md'), 'utf8');

  const municipalities = JSON.parse(fs.readFileSync(municipalitiesPath, 'utf8'));
  const columns = JSON.parse(fs.readFileSync(columnsPath, 'utf8'));
  const items = JSON.parse(fs.readFileSync(itemsPath, 'utf8'));
  const snapshots = fs.existsSync(snapshotsPath)
    ? JSON.parse(fs.readFileSync(snapshotsPath, 'utf8'))
    : {};

  let changed = false;
  const officialTexts = [];

  // 1. 公式ページ取得 & スナップショット差分チェック
  for (const city of municipalities) {
    const fetched = await fetchTextSafe(city.officialWastePortal);
    if (!fetched.ok) {
      console.warn(`Fetch failed for ${city.name}: ${fetched.status} ${fetched.error || ''}`);
      continue;
    }
    officialTexts.push({ city: city.name, slug: city.slug, url: city.officialWastePortal, text: fetched.text });

    const prevHash = snapshots[city.slug]?.hash;
    if (prevHash !== fetched.hash) {
      snapshots[city.slug] = {
        hash: fetched.hash,
        checkedAt: new Date().toISOString().slice(0, 10),
      };
      changed = true;
    }
  }

  // 2. 重複しない高需要コラムを1本生成（既存テーマと重複しない場合のみ）
  const existingTitles = columns.map((c) => `- ${c.slug}: ${c.title}`).join('\n');
  const itemList = items.map((i) => `${i.slug} (${i.name})`).join(', ');
  const cityList = municipalities.map((m) => `${m.slug} (${m.name})`).join(', ');

  const draftPrompt = `あなたは「手放すナビ（https://hikitori-navi.com）」の編集長です。
以下のガイドラインと既存コラム一覧を踏まえ、既存記事とテーマが重複しない高需要な比較・解説コラムを1本だけJSONで作成してください。

【SEO・品質ガイドライン】
${seoGuidelines}

【既存コラム一覧（重複厳禁）】
${existingTitles}

【サイト内の対象品目】
${itemList}

【サイト内の対象自治体】
${cityList}

【公式ページ取得テキスト（根拠資料）】
${officialTexts.map((o) => `## ${o.city} (${o.url})\n${o.text.slice(0, 1500)}`).join('\n\n')}

【出力JSONスキーマ】
{
  "shouldCreate": boolean (重複しない適切なテーマがある場合のみ true),
  "skipReason": string | null,
  "article": {
    "slug": "english-kebab-case",
    "title": "日本語タイトル（35〜55文字程度）",
    "description": "メタディスクリプション（100〜140文字）",
    "publishedAt": "${new Date().toISOString().slice(0, 10)}",
    "category": "比較ガイド / 費用・手続き / 自治体比較 のいずれか",
    "readMinutes": 5,
    "relatedItems": ["itemsにあるslugを2〜4個"],
    "relatedCities": ["municipalitiesにあるslugを2〜4個"],
    "sections": [
      {
        "heading": "見出し",
        "paragraphs": ["200〜350文字の段落を2〜3個"],
        "list": ["箇条書き項目（必要なセクションのみ）"],
        "table": { "headers": ["列1", "列2", "列3"], "rows": [["...", "...", "..."]] }
      }
    ]
  }
}

注意：
- 本文合計は必ず 2,000文字以上（sections を4〜5個、比較表を1つ以上含む）。
- 架空の体験談・架空の店舗価格・断定的な虚偽情報は厳禁（確認できない細部は「要事前確認」「目安」とするか null 厳守）。`;

  const draft = await callGemini(draftPrompt, { temperature: 0.3, jsonMode: true });

  if (draft.shouldCreate && draft.article) {
    const totalChars = JSON.stringify(draft.article.sections).length;
    const isDupSlug = columns.some((c) => c.slug === draft.article.slug);

    // 3. 別AIによるファクトチェック（検品）
    const factCheckPrompt = `あなたは厳格なファクトチェッカーです。以下の新規コラム案を、ガイドラインおよび公式根拠テキストと照合して検品してください。

【SEO・品質ガイドライン】
${seoGuidelines}

【既存コラム一覧】
${existingTitles}

【公式根拠テキスト】
${officialTexts.map((o) => `## ${o.city}\n${o.text.slice(0, 1200)}`).join('\n\n')}

【検品対象の記事JSON】
${JSON.stringify(draft.article, null, 2)}

【出力JSON】
{
  "passed": boolean,
  "issues": ["問題点があれば具体的に列挙。問題なければ空配列"]
}`;

    const check = await callGemini(factCheckPrompt, { temperature: 0.0, jsonMode: true });

    if (!check.passed || isDupSlug || totalChars < 1500) {
      const reason = [
        isDupSlug ? `Duplicate slug: ${draft.article.slug}` : '',
        totalChars < 1500 ? `Too short (${totalChars} chars)` : '',
        ...(check.issues || []),
      ]
        .filter(Boolean)
        .join('\n- ');

      await createGitHubIssue(
        `[Safe AI Auto Update] コラム公開を保留しました (${draft.article.slug})`,
        `ファクトチェックまたは品質基準を満たさなかったため、公開を保留しました。\n\n### 検出された問題\n- ${reason}`
      );
      console.warn('Fact-check failed; article withheld:', reason);
    } else {
      columns.push(draft.article);
      fs.writeFileSync(columnsPath, `${JSON.stringify(columns, null, 2)}\n`, 'utf8');
      changed = true;
      console.log('Added verified column:', draft.article.slug);
    }
  } else {
    console.log('Column creation skipped:', draft.skipReason || 'No new topic');
  }

  if (changed) {
    fs.writeFileSync(snapshotsPath, `${JSON.stringify(snapshots, null, 2)}\n`, 'utf8');
  }
  setOutput('changed', changed ? 'true' : 'false');
}

main().catch(async (err) => {
  console.error(err);
  await createGitHubIssue(
    '[Safe AI Auto Update] 実行エラー',
    `定期自動更新スクリプトの実行中にエラーが発生しました。\n\n\`\`\`\n${String(err.stack || err)}\n\`\`\``
  );
  process.exit(1);
});

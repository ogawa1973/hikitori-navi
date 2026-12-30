import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { callGemini as callGeminiWithFallback } from './gemini-client.mjs';

const ROOT = process.cwd();
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_REPOSITORY = process.env.GITHUB_REPOSITORY;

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
  return callGeminiWithFallback(GEMINI_API_KEY, prompt, { temperature, jsonMode });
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
  const changedCities = [];
  const newCities = [];
  const failedCities = [];
  const officialTexts = [];
  const today = new Date().toISOString().slice(0, 10);

  // 1. 1都6県（全316自治体）の公式ページを並列取得 & スナップショット差分チェック
  const CONCURRENCY = 10;
  let cursor = 0;

  async function worker() {
    while (cursor < municipalities.length) {
      const idx = cursor++;
      const city = municipalities[idx];
      const fetched = await fetchTextSafe(city.officialWastePortal);
      if (!fetched.ok) {
        failedCities.push(`${city.prefecture} ${city.name} (${fetched.status || 'timeout'})`);
        console.warn(`Fetch failed for ${city.name}: ${fetched.status} ${fetched.error || ''}`);
        continue;
      }

      officialTexts.push({
        city: city.name,
        prefecture: city.prefecture,
        slug: city.slug,
        url: city.officialWastePortal,
        text: fetched.text,
      });

      const prevEntry = snapshots[city.slug];
      if (!prevEntry?.hash) {
        newCities.push(`${city.prefecture} ${city.name}`);
        snapshots[city.slug] = { hash: fetched.hash, checkedAt: today };
        changed = true;
      } else if (prevEntry.hash !== fetched.hash) {
        changedCities.push({
          slug: city.slug,
          prefecture: city.prefecture,
          name: city.name,
          url: city.officialWastePortal,
          prevCheckedAt: prevEntry.checkedAt || '不明',
        });
        snapshots[city.slug] = { hash: fetched.hash, checkedAt: today };
        changed = true;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(
    `Snapshot check complete: total=${municipalities.length}, ok=${officialTexts.length}, changed=${changedCities.length}, new=${newCities.length}, failed=${failedCities.length}`
  );

  if (changedCities.length > 0) {
    const listLines = changedCities
      .slice(0, 50)
      .map((c) => `- ${c.prefecture} ${c.name}（前回: ${c.prevCheckedAt}）: ${c.url}`)
      .join('\n');
    const suffix = changedCities.length > 50 ? `\n...ほか ${changedCities.length - 50} 件` : '';
    await createGitHubIssue(
      `[Safe AI Auto Update] 公式ごみ案内ページの変更を検知 (${changedCities.length}自治体)`,
      `1都6県（全${municipalities.length}自治体）の定期監視で、以下の公式ページに差分を検知しました。\nルールや手数料の改定がないか確認し、必要に応じて \`src/data/municipality_item_rules.json\` を更新してください。\n\n${listLines}${suffix}`
    );
  }

  if (changed) {
    fs.writeFileSync(snapshotsPath, `${JSON.stringify(snapshots, null, 2)}\n`, 'utf8');
  }

  // Gemini への根拠テキストは変更検知自治体＋1都6県からローテーション抽出した最大20件に絞る
  const changedSlugSet = new Set(changedCities.map((c) => c.slug));
  const prioritized = officialTexts.filter((o) => changedSlugSet.has(o.slug));
  const dayOffset = Math.floor(Date.now() / 86400000) % Math.max(1, officialTexts.length);
  const rotated = [...officialTexts.slice(dayOffset), ...officialTexts.slice(0, dayOffset)].filter(
    (o) => !changedSlugSet.has(o.slug)
  );
  const promptOfficialTexts = [...prioritized, ...rotated].slice(0, 20);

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

【公式ページ取得テキスト（根拠資料・抜粋）】
${promptOfficialTexts.map((o) => `## ${o.prefecture} ${o.city} (${o.url})\n${o.text.slice(0, 1500)}`).join('\n\n')}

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

  try {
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

【公式根拠テキスト（抜粋）】
${promptOfficialTexts.map((o) => `## ${o.prefecture} ${o.city}\n${o.text.slice(0, 1200)}`).join('\n\n')}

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
  } catch (aiErr) {
    console.warn('Column generation skipped due to Gemini error:', aiErr);
    await createGitHubIssue(
      '[Safe AI Auto Update] コラム自動生成をスキップしました',
      `公式スナップショット監視は完了しましたが、Gemini の応答解析に失敗したため今回のコラム生成をスキップしました。\n\n\`\`\`\n${String(aiErr?.stack || aiErr)}\n\`\`\``
    );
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

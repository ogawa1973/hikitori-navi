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

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ja,en-US;q=0.8,en;q=0.5',
};

function isSoft404(finalUrl, html) {
  if (/notfound|404\.html/i.test(finalUrl)) return true;
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1] : '';
  return /ページが見つかりません|見つかりませんでした|404\s*Not\s*Found|Not Found/i.test(title);
}

async function fetchTextSafe(url, timeoutMs = 15000) {
  try {
    const res = await fetch(url, {
      headers: BROWSER_HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, status: res.status, text: '' };
    const html = await res.text();
    if (isSoft404(res.url, html)) return { ok: false, status: 404, text: '' };
    const text = stripHtml(html).slice(0, 12000);
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    return { ok: true, status: res.status, finalUrl: res.url, text, hash, html };
  } catch (err) {
    return { ok: false, status: 0, text: '', error: String(err) };
  }
}

function scoreWasteLink(href, innerHtml) {
  if (/^mailto:|^tel:|^javascript:|^#/i.test(href)) return -100;
  const cleanText = innerHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  let score = 0;
  if (/ごみ|ゴミ/.test(cleanText)) score += 10;
  if (/家庭ごみ|ごみの出し方|ごみ・リサイクル|資源とごみ|ごみと資源|ごみ分別/.test(cleanText)) score += 15;
  if (/リサイクル|資源/.test(cleanText)) score += 5;
  if (/廃棄物|清掃/.test(cleanText)) score += 3;
  if (/gomi|waste|recycle|shigen/.test(href)) score += 6;
  if (/分別|出し方|収集/.test(cleanText)) score += 4;
  if (/\.pdf$/i.test(href)) score -= 8;
  if (/事業系|産業廃棄物|し尿|犬|猫|募金|入札|職員/.test(cleanText)) score -= 10;
  return score;
}

async function discoverOfficialWasteUrl(origUrl) {
  let origin;
  try {
    origin = new URL(origUrl).origin;
  } catch {
    return null;
  }

  for (const sub of ['/', '/sitemap.html', '/kurashi/', '/life/']) {
    const page = await fetchTextSafe(origin + sub, 12000);
    if (!page.ok || !page.html) continue;

    const linkRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    const candidates = [];
    let m;
    while ((m = linkRe.exec(page.html))) {
      const href = m[1].trim();
      const score = scoreWasteLink(href, m[2]);
      if (score >= 8) {
        try {
          const abs = new URL(href, page.finalUrl).toString();
          if (abs.startsWith('http')) candidates.push({ url: abs, score });
        } catch {}
      }
    }
    candidates.sort((a, b) => b.score - a.score);

    const seen = new Set();
    for (const c of candidates) {
      if (seen.has(c.url)) continue;
      seen.add(c.url);
      if (seen.size > 5) break;
      const check = await fetchTextSafe(c.url, 10000);
      if (check.ok) {
        return {
          url: check.finalUrl,
          text: check.text,
          hash: check.hash,
        };
      }
    }
  }
  return null;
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

function daysBetween(dateStrA, dateStrB) {
  const a = new Date(dateStrA).getTime();
  const b = new Date(dateStrB).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.floor(Math.abs(b - a) / 86400000);
}

async function main() {
  const municipalitiesPath = path.join(ROOT, 'src/data/municipalities.json');
  const rulesPath = path.join(ROOT, 'src/data/municipality_item_rules.json');
  const columnsPath = path.join(ROOT, 'src/data/columns.json');
  const itemsPath = path.join(ROOT, 'src/data/items.json');
  const snapshotsPath = path.join(ROOT, 'src/data/official_snapshots.json');
  const seoGuidelines = fs.readFileSync(path.join(ROOT, 'SEO_GUIDELINES.md'), 'utf8');

  const municipalities = JSON.parse(fs.readFileSync(municipalitiesPath, 'utf8'));
  const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
  const columns = JSON.parse(fs.readFileSync(columnsPath, 'utf8'));
  const items = JSON.parse(fs.readFileSync(itemsPath, 'utf8'));
  const snapshots = fs.existsSync(snapshotsPath)
    ? JSON.parse(fs.readFileSync(snapshotsPath, 'utf8'))
    : {};

  let changed = false;
  const changedCities = [];
  const newCities = [];
  const failedCities = [];
  const brokenUrls = [];
  const repairedUrls = [];
  const officialTexts = [];
  const today = new Date().toISOString().slice(0, 10);

  // 1. 1都6県（全316自治体）の公式ページを並列取得 & スナップショット差分・リンク切れ自動修復
  const CONCURRENCY = 10;
  let cursor = 0;

  async function worker() {
    while (cursor < municipalities.length) {
      const idx = cursor++;
      const city = municipalities[idx];
      let fetched = await fetchTextSafe(city.officialWastePortal);
      const prevEntry = snapshots[city.slug] || {};

      if (!fetched.ok) {
        const repaired = await discoverOfficialWasteUrl(city.officialWastePortal);
        if (repaired) {
          const oldUrl = city.officialWastePortal;
          city.officialWastePortal = repaired.url;
          repairedUrls.push(`${city.prefecture} ${city.name}: ${oldUrl} -> ${repaired.url}`);
          fetched = { ok: true, status: 200, text: repaired.text, hash: repaired.hash };
          changed = true;
          console.log(`Auto-repaired URL for ${city.name}: ${repaired.url}`);
        } else {
          const failCount = (prevEntry.failCount || 0) + 1;
          failedCities.push(`${city.prefecture} ${city.name} (${fetched.status || 'timeout'})`);
          snapshots[city.slug] = { ...prevEntry, failCount, lastFailAt: today };
          if (failCount === 3) {
            brokenUrls.push(`${city.prefecture} ${city.name} (${fetched.status || 'timeout'}): ${city.officialWastePortal}`);
          }
          changed = true;
          console.warn(`Fetch failed for ${city.name}: ${fetched.status} ${fetched.error || ''}`);
          continue;
        }
      }

      officialTexts.push({
        city: city.name,
        prefecture: city.prefecture,
        slug: city.slug,
        url: city.officialWastePortal,
        text: fetched.text,
      });

      if (!prevEntry.hash) {
        newCities.push(`${city.prefecture} ${city.name}`);
        snapshots[city.slug] = { hash: fetched.hash, checkedAt: today, failCount: 0 };
        changed = true;
      } else if (prevEntry.hash !== fetched.hash) {
        changedCities.push({
          slug: city.slug,
          prefecture: city.prefecture,
          name: city.name,
          url: city.officialWastePortal,
          prevCheckedAt: prevEntry.checkedAt || '不明',
          text: fetched.text,
        });
        snapshots[city.slug] = { hash: fetched.hash, checkedAt: today, failCount: 0 };
        changed = true;
      } else if (prevEntry.failCount) {
        snapshots[city.slug] = { ...prevEntry, failCount: 0 };
        changed = true;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(
    `Snapshot check complete: total=${municipalities.length}, ok=${officialTexts.length}, repaired=${repairedUrls.length}, changed=${changedCities.length}, new=${newCities.length}, failed=${failedCities.length}`
  );

  if (repairedUrls.length > 0) {
    fs.writeFileSync(municipalitiesPath, `${JSON.stringify(municipalities, null, 2)}\n`, 'utf8');
    await createGitHubIssue(
      `[Safe AI Auto Update] 公式URLを自動修復しました (${repairedUrls.length}自治体)`,
      `リンク切れ（404等）を検知した自治体について、公式ドメイン内の「ごみ・リサイクル」実ページを自動探索・HTTP 200確認のうえ \`municipalities.json\` を修復しました。\n\n${repairedUrls.map((u) => `- ${u}`).join('\n')}`
    );
  }

  if (brokenUrls.length > 0) {
    await createGitHubIssue(
      `[Safe AI Auto Update] 公式URLの3日連続取得失敗 (${brokenUrls.length}自治体)`,
      `自動修復を試みましたが解決できず、3日連続で取得失敗（404等）となりました。URL変更・移転がないか確認してください。\n\n${brokenUrls.map((u) => `- ${u}`).join('\n')}`
    );
  }

  // 2. 変更検知された自治体のルール自動更新（1日最大3自治体・別AIファクトチェック付き）
  const updatedRuleCities = [];
  for (const ch of changedCities.slice(0, 3)) {
    const cityRules = rules.filter((r) => r.municipalitySlug === ch.slug);
    if (cityRules.length === 0) continue;

    const ruleUpdatePrompt = `あなたは「手放すナビ」の自治体データ保守担当です。
以下の自治体公式ごみ案内ページの最新テキストを確認し、現在の登録ルールから「変更・修正が必要な品目のみ」を抽出してください。

【対象自治体】${ch.prefecture} ${ch.name} (${ch.slug})
【公式URL】${ch.url}

【公式ページ取得テキスト】
${ch.text.slice(0, 9000)}

【現在の登録ルール（${cityRules.length}品目）】
${JSON.stringify(
  cityRules.map((r) => ({
    itemSlug: r.itemSlug,
    isCollectible: r.isCollectible,
    statusLabel: r.statusLabel,
    officialNote: r.officialNote,
    exceptions: r.exceptions,
  })),
  null,
  2
)}

【出力JSON】
{
  "hasRuleChanges": boolean,
  "updates": [
    {
      "itemSlug": "変更が必要な品目slug",
      "isCollectible": boolean,
      "statusLabel": "短い結論ラベル（25文字以内）",
      "officialNote": "一次情報に基づく簡潔な要約（推測禁止・不明点は要事前確認）",
      "exceptions": ["固有の特例・例外（最大3つ）"]
    }
  ]
}

注意：公式ページに明記されていない憶測での変更は厳禁です。お知らせ日付の変更などごみ分別に関係ない差分のみの場合は hasRuleChanges: false, updates: [] を返してください。`;

    try {
      const proposal = await callGemini(ruleUpdatePrompt, { temperature: 0.1, jsonMode: true });
      if (!proposal.hasRuleChanges || !Array.isArray(proposal.updates) || proposal.updates.length === 0) {
        continue;
      }

      const factCheckRulePrompt = `あなたは厳格なファクトチェッカーです。
以下の自治体ルール更新案が、公式ページ取得テキストに確実に根拠を持っているか検証してください。推測や誇張・誤認が1つでもあれば passed: false にしてください。

【公式ページ取得テキスト】
${ch.text.slice(0, 9000)}

【更新案】
${JSON.stringify(proposal.updates, null, 2)}

【出力JSON】
{ "passed": boolean, "issues": ["問題点があれば列挙"] }`;

      const check = await callGemini(factCheckRulePrompt, { temperature: 0.0, jsonMode: true });
      if (!check.passed) {
        await createGitHubIssue(
          `[Safe AI Auto Update] ルール自動更新を保留 (${ch.prefecture} ${ch.name})`,
          `公式ページの差分を検知し更新案を作成しましたが、ファクトチェックで保留となりました。\n\n### 指摘事項\n- ${(check.issues || []).join('\n- ')}\n\n公式URL: ${ch.url}`
        );
        continue;
      }

      let cityAppliedCount = 0;
      for (const upd of proposal.updates) {
        const target = rules.find((r) => r.municipalitySlug === ch.slug && r.itemSlug === upd.itemSlug);
        if (!target) continue;
        if (typeof upd.isCollectible === 'boolean') target.isCollectible = upd.isCollectible;
        if (typeof upd.statusLabel === 'string' && upd.statusLabel.trim()) target.statusLabel = upd.statusLabel.trim();
        if (typeof upd.officialNote === 'string') target.officialNote = upd.officialNote.trim();
        if (Array.isArray(upd.exceptions)) target.exceptions = upd.exceptions.filter((x) => typeof x === 'string' && x.trim());
        target.lastCheckedAt = today;
        cityAppliedCount++;
      }

      if (cityAppliedCount > 0) {
        updatedRuleCities.push(`${ch.prefecture} ${ch.name} (${cityAppliedCount}品目)`);
        changed = true;
      }
    } catch (ruleErr) {
      console.warn(`Rule auto-update skipped for ${ch.name}:`, ruleErr);
    }
  }

  if (updatedRuleCities.length > 0) {
    fs.writeFileSync(rulesPath, `${JSON.stringify(rules, null, 2)}\n`, 'utf8');
    console.log('Auto-updated municipality rules:', updatedRuleCities.join(', '));
  }

  if (changedCities.length > 0) {
    const listLines = changedCities
      .slice(0, 50)
      .map((c) => `- ${c.prefecture} ${c.name}（前回: ${c.prevCheckedAt}）: ${c.url}`)
      .join('\n');
    const autoNote =
      updatedRuleCities.length > 0
        ? `\n\n### 自動反映済み（ファクトチェック通過）\n- ${updatedRuleCities.join('\n- ')}`
        : '';
    const suffix = changedCities.length > 50 ? `\n...ほか ${changedCities.length - 50} 件` : '';
    await createGitHubIssue(
      `[Safe AI Auto Update] 公式ごみ案内ページの変更を検知 (${changedCities.length}自治体)`,
      `1都6県（全${municipalities.length}自治体）の定期監視で、以下の公式ページに差分を検知しました。${autoNote}\n\n### 差分検知リスト\n${listLines}${suffix}`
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

  // 3. 既存コラムの鮮度チェック & 自動最新化（60日以上未更新、または変更検知自治体に関連する最古記事を1本/日）
  let refreshedExistingColumn = false;
  const candidateColumns = columns
    .map((c, index) => {
      const lastDate = c.updatedAt || c.publishedAt;
      const ageDays = daysBetween(lastDate, today);
      const touchesChangedCity = c.relatedCities?.some((citySlug) => changedSlugSet.has(citySlug));
      return { col: c, index, lastDate, ageDays, touchesChangedCity };
    })
    .filter((x) => x.ageDays >= 60 || x.touchesChangedCity)
    .sort((a, b) => Number(b.touchesChangedCity) - Number(a.touchesChangedCity) || b.ageDays - a.ageDays);

  if (candidateColumns.length > 0) {
    const targetEntry = candidateColumns[0];
    const targetCol = targetEntry.col;
    const refreshPrompt = `あなたは「手放すナビ」の編集長です。
以下の既存コラムについて、最新の自治体公式テキストやガイドラインと照合し、内容の最新化・追記・修正が必要かどうかを判定してください。

【SEO・品質ガイドライン】
${seoGuidelines}

【対象コラム（slug変更厳禁）】
${JSON.stringify(targetCol, null, 2)}

【最新の公式根拠テキスト（抜粋）】
${promptOfficialTexts.map((o) => `## ${o.prefecture} ${o.city} (${o.url})\n${o.text.slice(0, 1500)}`).join('\n\n')}

【出力JSON】
{
  "needsUpdate": boolean,
  "updateSummary": "変更理由の要約",
  "article": {
    "slug": "${targetCol.slug}",
    "title": "...",
    "description": "...",
    "publishedAt": "${targetCol.publishedAt}",
    "updatedAt": "${today}",
    "category": "${targetCol.category}",
    "readMinutes": ${targetCol.readMinutes},
    "relatedItems": ${JSON.stringify(targetCol.relatedItems)},
    "relatedCities": ${JSON.stringify(targetCol.relatedCities)},
    "sections": [ ... ]
  }
}

注意：
- slug と publishedAt は絶対に変更しないでください。
- 既存の有益な解説や比較表を削らず、古い記述の修正や最新特例の追記を行ってください（本文1,500文字以上維持）。
- 一次情報にない架空の事実・架空の料金・体験談は厳禁です。`;

    try {
      const refreshDraft = await callGemini(refreshPrompt, { temperature: 0.2, jsonMode: true });
      if (refreshDraft.needsUpdate && refreshDraft.article && refreshDraft.article.slug === targetCol.slug) {
        const refreshedChars = JSON.stringify(refreshDraft.article.sections).length;
        const factCheckRefreshPrompt = `あなたは厳格なファクトチェッカーです。既存コラムの更新案をガイドラインおよび公式根拠テキストと照合して検品してください。

【SEO・品質ガイドライン】
${seoGuidelines}

【公式根拠テキスト（抜粋）】
${promptOfficialTexts.map((o) => `## ${o.prefecture} ${o.city}\n${o.text.slice(0, 1200)}`).join('\n\n')}

【更新後コラムJSON】
${JSON.stringify(refreshDraft.article, null, 2)}

【出力JSON】
{ "passed": boolean, "issues": ["問題点があれば列挙"] }`;

        const refreshCheck = await callGemini(factCheckRefreshPrompt, { temperature: 0.0, jsonMode: true });
        if (refreshCheck.passed && refreshedChars >= 1500) {
          refreshDraft.article.slug = targetCol.slug;
          refreshDraft.article.publishedAt = targetCol.publishedAt;
          refreshDraft.article.updatedAt = today;
          columns[targetEntry.index] = refreshDraft.article;
          fs.writeFileSync(columnsPath, `${JSON.stringify(columns, null, 2)}\n`, 'utf8');
          changed = true;
          refreshedExistingColumn = true;
          console.log('Refreshed existing column:', targetCol.slug, '| reason:', refreshDraft.updateSummary);
        } else {
          await createGitHubIssue(
            `[Safe AI Auto Update] 既存コラム更新を保留 (${targetCol.slug})`,
            `既存コラムの最新化を試みましたが、ファクトチェックまたは文字数基準を満たさなかったため保留しました。\n\n### 指摘事項\n- ${(refreshCheck.issues || []).join('\n- ')}`
          );
        }
      }
    } catch (refreshErr) {
      console.warn('Existing column refresh skipped:', refreshErr);
    }
  }

  // 4. 既存更新が行われなかった日は、重複しない高需要コラムを1本生成（既存テーマと重複しない場合のみ）
  if (!refreshedExistingColumn) {
    const existingTitles = columns.map((c) => `- ${c.slug}: ${c.title}`).join('\n');
    const itemList = items.map((i) => `${i.slug} (${i.name})`).join(', ');
    const cityList = municipalities.map((m) => `${m.slug} (${m.name})`).join(', ');

    const draftPrompt = `あなたは「手放すナビ（https://hikitori-navi.com）」の編集長兼、自治体の廃棄物ルールとリユース現場に精通した実務ライターです。
以下のガイドラインと既存コラム一覧を踏まえ、既存記事とテーマが重複せず、**「普通の検索や一般的なAIへの質問では引き出せない、実務目線の深い切り口・自治体間のギャップ比較・現場の落とし穴」** を盛り込んだ味のある凝ったコラムを1本だけJSONで作成してください。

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

【記事を「凝った味のある内容」にするための必須要件】
1. **凡庸な総花記事を禁止**：単に「自治体で捨てる・業者に頼む」を並べるのではなく、**公式テキストから読み取れる自治体同士のルール差・境界線（例：同じ品目でも自治体によって可燃/不燃/粗大/収集不可が分かれるポイント、搬入可否の分かれ目）** を具体的に対比すること。
2. **「現場でつまずく落とし穴」と「損得の分岐点」を言語化**：受付で断られやすい条件、処理券・予約・解体・抜水/絶縁などの省くと回収されない実務ポイント、問い合わせ前に手元にメモすべき情報など、実際に動く人が「そこまで書いてあるのか」と感じる具体性を入れること。
3. **読者の状況別・意思決定テーブル（通な比較軸）**：比較表（\`table\`）は単なる項目羅列ではなく、「車がない・急ぎ・1円でも安く・大量にある」など状況別の最適解や、買い替えレシート要否・断られやすい条件など実務の比較軸を入れること。
4. **場面が浮かぶ導入と具体的な見出し**：「〇〇でお困りではありませんか？」といった平坦な導入や「〜について」「まとめ」のような機械的見出しを避け、読者が「まさに自分の状況だ」と感じる具体シーンから入ること。
5. **生々しいFAQと一次情報厳守**：FAQには「買替せずに土だけ捨てたい」「膨張した電池は店舗BOXに入る？」など実際に検索されるリアルな疑問を含めること。ただし誇張・嘘・架空の体験談は一切禁止（確認できない細部は「要事前確認」「目安」とするか \`null\` 厳守）。

【出力JSONスキーマ】
{
  "shouldCreate": boolean (重複しない適切なテーマがある場合のみ true),
  "skipReason": string | null,
  "article": {
    "slug": "english-kebab-case",
    "title": "日本語タイトル（35〜55文字程度・検索意図＋独自切り口が伝わるもの）",
    "description": "メタディスクリプション（100〜140文字）",
    "publishedAt": "${today}",
    "category": "比較ガイド / 費用・手続き / 自治体比較 のいずれか",
    "readMinutes": 5,
    "relatedItems": ["itemsにあるslugを2〜4個"],
    "relatedCities": ["municipalitiesにあるslugを2〜4個"],
    "sections": [
      {
        "heading": "具体的な見出し",
        "paragraphs": ["250〜400文字の読み応えのある段落を2〜3個"],
        "list": ["実践的なチェック項目（必要なセクションのみ）"],
        "table": { "headers": ["列1", "列2", "列3", "列4"], "rows": [["...", "...", "...", "..."]] }
      }
    ]
  }
}

注意：
- 本文合計は必ず 2,100文字以上（sections を4〜6個、比較表を1つ以上含む）。
- 架空の体験談・架空の店舗価格・断定的な虚偽情報は厳禁（確認できない細部は「要事前確認」「目安」とするか null 厳守）。`;

    try {
      const draft = await callGemini(draftPrompt, { temperature: 0.45, jsonMode: true });

      if (draft.shouldCreate && draft.article) {
        const totalChars = JSON.stringify(draft.article.sections).length;
        const isDupSlug = columns.some((c) => c.slug === draft.article.slug);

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

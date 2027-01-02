# AGENTS.md — 手放すナビ（hikitori-navi）開発・運用ガイド

このリポジトリは、首都圏1都7県（埼玉63・東京62・千葉54・茨城44・群馬35・神奈川33・山梨27・栃木25＝計343自治体）を対象に、自治体で捨てにくい「適正処理困難物・特殊ゴミ」の公式収集ルールと持ち込み先・処分ルートを比較できる静的ガイドサイト **「手放すナビ（https://hikitori-navi.com/）」** のソースコードです。

**作業前に必ず [SEO_GUIDELINES.md](./SEO_GUIDELINES.md) も確認してください。**  
**新規コラム執筆・既存記事のリライト時は、必ず [サイト管理/ai-writing-guide.md](./サイト管理/ai-writing-guide.md)（ローカルにある場合）も確認し、「1段階ずらした一次情報・自治体間ギャップ比較・実務の比較軸・場面が浮かぶ導入・生々しいFAQ」の5ルールを適用してください。**

---

## 1. 技術スタック・ディレクトリ構成

- **フレームワーク**: Astro v5（静的サイト生成 / `output: "static"`）＋ `@astrojs/sitemap`
- **ホスティング**: Cloudflare Pages（`main` ブランチへのプッシュで自動デプロイ）
- **主要ディレクトリ・ファイル**:
  - `src/layouts/BaseLayout.astro`: 共通レイアウト（GA4 `G-ZJWL75ER3D`、AdSense `ca-pub-2408759559870561`、CTAクリック計測、ヘッダー・フッター）
  - `src/pages/index.astro`: トップページ（自治体×品目検索、お役立ちコラムグループ表示）
  - `src/pages/[city]/index.astro` / `src/pages/[city]/[item].astro`: 自治体別・自治体×品目別ページ
  - `src/pages/items/[item].astro`: 品目別の首都圏1都7県一覧ページ
  - `src/pages/columns/index.astro` / `src/pages/columns/[slug].astro`: お役立ちコラム
  - `src/pages/services.astro` / `src/pages/contact.astro`: 制作・開発依頼ページ / お問い合わせ（Formspree）
  - `src/data/`:
    - `municipalities.json`: 自治体マスタ（`officialWastePortal`, `department`, `phone`, `selfDropoff` 等）
    - `items.json`: 品目マスタ（キーワード・カテゴリ・`monetizationType` 等）
    - `municipality_item_rules.json`: 自治体×品目ごとの公式収集可否・特例・最終確認日
    - `dropoff_providers.json`: ホームセンター・家電量販店・リサイクル拠点等の持ち込み先データ
    - `item_guides.json`: 品目別の費用比較・手順ガイド
    - `columns.json`: お役立ちコラム記事データ
    - `affiliate_links.json`: アフィリエイトCTA設定（必ず `rel="nofollow sponsored"`・PR表記を維持）
  - `public/`: `ads.txt`, `robots.txt`, `favicon.svg`, `images/`

---

## 2. コマンド・ビルド手順

Windows 環境ではテレメトリを無効化してビルドを実行してください。

```powershell
# 開発サーバー
$env:ASTRO_TELEMETRY_DISABLED="1"; npm run dev

# 本番ビルド（5,100ページ超を生成するため数十秒かかります）
$env:ASTRO_TELEMETRY_DISABLED="1"; npm run build
```

- 変更を加えたら、コミット前に必ず `npm run build` がエラーなく完了することを確認してください。

---

## 3. 厳守すべきプロジェクトルール

1. **既存 URL（`slug`）を変更しない**
   - `municipalities.json`、`items.json`、`columns.json` の既存 `slug` は検索エンジンにインデックス済みのため、タイトルや本文を更新する場合でも `slug` は変更しないでください。
2. **一次情報ベース・推測禁止（SEO / YMYL / 法令対策）**
   - 自治体のゴミ分別ルール、手数料、持ち込み条件、電話番号・公式URLを推測や記憶だけで書かないでください。確認できない細部は「要事前確認」と明記してください。
   - 他サイト・自治体PDFからのコピー＆ペースト（著作権侵害）は禁止です。必ずオリジナル文で要約し、出典リンク（`officialWastePortal`）を案内してください。
3. **アフィリエイト・広告表記**
   - `src/data/affiliate_links.json` を利用するCTA枠では、必ず PR・広告表記と `rel="nofollow sponsored noopener noreferrer"` を維持し、誇大表現（「絶対無料」「確実に高額」など）を避けてください。
4. **モバイルファースト・UI方針**
   - スマホでの閲覧性・スクロール量・表示速度を重視します。ページ下部に大量のリンク一覧を増やさないでください（全自治体一覧は `/items/[item]/` へ誘導）。

---

## 4. マルチエージェント併用時の運用ルール（Muse Code / Antigravity）

- 同じファイルを同時に編集しないでください。1タスクごとに作業担当ツールを分け、区切りごとに `git status` と `git commit` で状態を同期してください。
- 大量のJSON（`municipality_item_rules.json` 等）を更新する際は、変更前後の件数・JSON構文エラーがないかをスクリプトおよび `npm run build` で検証してください。
- 多数自治体をまとめて調査する場合は、5〜6自治体ずつのバッチに分割して並列リサーチ（読み取り・Web検索のみ）を行い、ファイル編集はメインエージェント側で一括統合してください（詳細は [SEO_GUIDELINES.md](./SEO_GUIDELINES.md) 参照）。

---

## 5. 自動化ワークフロー・分析基盤（GitHub Actions）

> **自動化・GSC・GA4・IndexNow の調査や変更を行う際は、[サイト管理/automation-workflows.md](./サイト管理/automation-workflows.md)（ローカルにある場合）も確認してください。また、自動更新が `main` へ自動コミットするため、作業開始前に `git pull --rebase origin main` で最新を取り込んでください。**

- **週次 SEO・GA4 自動分析**（`.github/workflows/weekly-seo-analytics.yml` / `scripts/weekly-seo-analytics.mjs`）
  - 毎週日曜 09:00 JST（および GitHub Actions からの手動実行 `workflow_dispatch`）で稼働します。
  - **Google Search Console（`sc-domain:hikitori-navi.com`）** と **GA4（プロパティ ID: `GA4_PROPERTY_ID` / 測定 ID: `G-ZJWL75ER3D`）** から直近データを API 取得し、Gemini で分析した改善アクションレポートを **GitHub Issues** へ自動投稿します。
  - 使用する GitHub Secrets：`GCP_SERVICE_ACCOUNT_JSON`、`GA4_PROPERTY_ID`、`GSC_SITE_URL`（任意・既定は `sc-domain:hikitori-navi.com`）、`GEMINI_API_KEY`。
- **IndexNow 自動通知**（`.github/workflows/indexnow.yml` / `scripts/submit-indexnow.mjs`）
  - `main` ブランチへのプッシュ時に変更 URL を IndexNow API へ自動送信します（詳細は [INDEXNOW.md](./INDEXNOW.md) 参照）。
- **定期自動更新**（`.github/workflows/safe-ai-auto-update.yml` / `scripts/safe-ai-auto-update.mjs`）
  - 毎日 10:00 JST に稼働し、全343自治体の公式ごみ案内ページを監視（404・リンク切れ検知時は公式ドメインから実URLを自動修復）します。
  - 既存記事と重複しない高需要テーマを選び、公式原文抽出（`null` 厳守）＋自治体間ギャップ・現場の落とし穴・状況別比較表を盛り込んだ実務記事（2,100字〜）を生成し、別AIファクトチェックおよび `npm run validate`・`npm run build` 検証を通過した場合のみプッシュします（失敗時は自動ロールバック＆GitHub Issue通知）。
- **ローカルでの GSC 一括取得（任意）**：`npm run gsc:fetch`（`scripts/fetch-gsc.mjs`、最大 25,000 行取得。認証鍵 `credentials/gcp-sa.json` および出力先 `analytics-reports/` は `.gitignore` 対象）。

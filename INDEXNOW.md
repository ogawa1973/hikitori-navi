# IndexNow 自動通知（Bing / Yahoo! JAPAN 等）運用ガイド

`hikitori-navi.com` では、`main` ブランチへのプッシュ（Cloudflare Pages デプロイ）に合わせて **IndexNow** 経由で Bing 等の対応検索エンジンへ新規・更新 URL を自動通知する仕組みを導入しています。

---

## 1. まず「総クロール（全URL送信）」は効果的か？

**結論：はい、「初回のみ」全URL（`noindex` を除く約7,463URL）の一括送信が効果的です。**

- **初回一括送信が有効な理由**
  - Bing 等は Google に比べて新規サイト・大規模サイト（7,000ページ超）の巡回ペースが控えめなため、初回に `sitemap-0.xml` 内のインデックス対象URLをまとめて通知しておくと、ページ発見と初期インデックスが早まります。
  - 本サイトの `noindex` 対象ページ（173件）は `astro.config.mjs` の設定により `sitemap-0.xml` から除外済みのため、全件送信してもインデックスさせたいページのみを安全に送れます。
  - IndexNow の1回あたりの送信上限は **10,000 URL** のため、本サイト（約7,463 URL）は1リクエストで送信可能です。
- **2回目以降の運用ルール**
  - 毎回全件を送り続けると過剰送信（スパム判定・レート制限）のリスクがあるため、**2回目以降は `git push` 時の差分URLのみを自動送信**する設定にしています。

---

## 2. 構成ファイル

- **APIキー認証ファイル**：`public/605cee03d475752a8956a2d27745798f.txt`
  - 本番 URL：`https://hikitori-navi.com/605cee03d475752a8956a2d27745798f.txt`
- **送信スクリプト**：`scripts/submit-indexnow.mjs`
  - `--all`：ビルド済み `dist/sitemap-*.xml` から全インデックス対象URLを読み込み、`https://api.indexnow.org/indexnow` へ送信します。
  - `--changed`（通常運用）：`git diff --name-only HEAD~1 HEAD` から変更ファイルを判定し、更新されたコラム・自治体ルール・ページURLのみを抽出して送信します（共通レイアウトやテンプレート変更時はサイトマップ全体を再通知）。
- **GitHub Actions ワークフロー**：`.github/workflows/indexnow.yml`
  - `main` ブランチへのプッシュ時（`src/**`, `public/**`, `astro.config.mjs` 変更時）に自動実行されます（Cloudflare Pages のデプロイ完了を待つため90秒待機後に送信）。

---

## 3. 初回「総クロール（全URL送信）」の実行手順

今回の変更を `main` へプッシュし、Cloudflare Pages のデプロイ完了後に以下のいずれかで初回全件送信を実行してください。

### 方法A：GitHub Actions から手動実行（推奨）
1. GitHub リポジトリの **「Actions」** タブを開く
2. 左側の **「IndexNow Auto Submit」** を選択
3. **「Run workflow」** をクリックし、`submit_all` を **`true`** に切り替えて実行

### 方法B：ローカルPCから実行
```powershell
$env:ASTRO_TELEMETRY_DISABLED="1"; npm run build
npm run indexnow:all
```

※ 送信成功時は `IndexNow accepted <件数> URL(s) (HTTP 200)`（または `202`）が出力されます。
※ Google 検索は IndexNow に未参加のため、Google 向けには従来通り Search Console の `sitemap-index.xml` を利用します。

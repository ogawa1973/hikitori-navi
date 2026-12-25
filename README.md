# 手放すナビ（hikitori-navi）

神奈川県 主要6市（横浜・川崎・相模原・藤沢・横須賀・平塚）× 特殊ゴミ10品目の公式ルールと持ち込み先・処分ルートを比較する Astro 静的サイトです。

## ディレクトリ構成

- `src/data/items.json`: 特殊ゴミ10品目マスター
- `src/data/municipalities.json`: 自治体基本情報・公式URL
- `src/data/dropoff_providers.json`: ホームセンター・カー用品店・法定窓口マスター
- `src/data/municipality_item_rules.json`: 自治体 × 品目 固有ルール（60件）
- `src/pages/`: トップページ、自治体ハブ、品目別比較、個別ガイド（計77ページ）
- `public/robots.txt`: クローラー・サイトマップ案内

## ローカルでのビルド・プレビュー

> Google ドライブ上では `node_modules` の展開エラーが起きやすいため、ローカルドライブ（例: `C:\projects\hikitori-navi`）でビルド・実行してください。

```powershell
npm install
npm run build
npm run preview
```

## 本番公開前チェックリスト

1. **`astro.config.mjs` と `public/robots.txt` のURL更新**
   - `https://hikitori-navi.example.com` を取得した本番ドメインに書き換える。
2. **デプロイ（Cloudflare Pages / Vercel 推奨）**
   - GitHub リポジトリへプッシュし、Cloudflare Pages または Vercel と連携。
   - ビルドコマンド: `npm run build` / 出力ディレクトリ: `dist`
3. **Google Search Console 登録**
   - 公開後、`https://<本番ドメイン>/sitemap-index.xml` をサイトマップとして送信する。
4. **ASP・アフィリエイト導線の追加**
   - A8.net / afb / アクセストレード等で提携後、`src/pages/[city]/[item].astro` の `.cta-card` に品目別の送客リンクを配置する。

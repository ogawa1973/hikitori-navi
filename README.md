# 手放すナビ（hikitori-navi）

首都圏1都7県（埼玉63・東京62・千葉54・茨城44・群馬35・神奈川33・山梨27・栃木25＝計343自治体）× 特殊ゴミ23品目の公式収集ルールと持ち込み先・処分ルートを比較できる Astro v5 静的サイト（[https://hikitori-navi.com/](https://hikitori-navi.com/)）です。

## 主な構成

- `src/data/municipalities.json`: 343自治体の公式案内URL・担当窓口・自己搬入情報
- `src/data/items.json`: 特殊ゴミ23品目マスター
- `src/data/municipality_item_rules.json`: 自治体 × 品目ルール（7,889件）
- `src/data/item_guides.json`: 品目別の費用比較表・手順・チェックリスト
- `src/data/dropoff_providers.json`: ホームセンター・家電量販店・認定窓口マスター（22件）
- `src/data/columns.json`: お役立ち比較コラム（28本〜）
- `src/data/affiliate_links.json`: CTA 送客設定（`rel="nofollow sponsored"`・PR表記維持）
- `src/pages/`: トップ、自治体別（`/[city]/`）、品目別（`/items/[item]/`）、個別ガイド（`/[city]/[item]/`）、コラム（`/columns/`）等（計8,292ページ）
- `scripts/`: データ検証（`validate-data.mjs`）、自動更新・URL修復（`safe-ai-auto-update.mjs`）、週次GSC/GA4分析（`weekly-seo-analytics.mjs`）、IndexNow送信（`submit-indexnow.mjs`）、ローカルGSC取得（`fetch-gsc.mjs`）

## ローカルでの開発・検証・ビルド

```powershell
npm install

# 開発サーバー
$env:ASTRO_TELEMETRY_DISABLED="1"; npm run dev

# データ整合性チェック
npm run validate

# 本番ビルド（静的HTML + サイトマップ生成）
$env:ASTRO_TELEMETRY_DISABLED="1"; npm run build
```

## デプロイ・運用ドキュメント

- ホスティング：`main` ブランチへのプッシュで **Cloudflare Pages** へ自動デプロイ
- 開発・運用ルール：[AGENTS.md](./AGENTS.md)
- SEO・品質・著作権ガードレール：[SEO_GUIDELINES.md](./SEO_GUIDELINES.md)
- IndexNow 自動通知：[INDEXNOW.md](./INDEXNOW.md)

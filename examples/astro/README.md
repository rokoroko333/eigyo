# Astro で使う例

Astro のサイトに、営業時間の表・定休日・「営業中」表示・構造化データ（JSON-LD）を入れる例です。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `src/data/shop.js` | 店舗の営業情報と JSON-LD 用の店舗情報（ここだけ書き換えればOK） |
| `src/components/Eigyo.astro` | 営業時間の表と定休日（ビルド時に生成）＋「営業中」表示（ブラウザで判定） |
| `src/components/EigyoJsonLd.astro` | `<head>` に入れる `<script type="application/ld+json">` |
| `src/pages/index.astro` | 使い方の例 |

## 使い方

1. `npm install eigyo`
2. `src/data/shop.js` と 2つのコンポーネントを、自分の Astro プロジェクトの同じ場所にコピー
3. レイアウトの `<head>` に `<EigyoJsonLd />`、表示したい場所に `<Eigyo />` を置く

```astro
---
import Eigyo from '../components/Eigyo.astro';
import EigyoJsonLd from '../components/EigyoJsonLd.astro';
---
<head>
  …
  <EigyoJsonLd />
</head>
<body>
  <Eigyo />
</body>
```

## 注意点

### 「祝日の場合は翌日」の定休日にも営業時間を書く

`closedDayOnHoliday: 'next-day'` は「定休日が祝日なら営業する」設定ですが、その曜日の営業時間が `weekly` にないと、祝日も営業時間なし（休み）になります。`shop.js` で定休日の月曜にも営業時間を書いているのはそのためです（表には「定休日」と出ます）。

### 「営業中」はブラウザで判定する

`describeStatus()` をコンポーネントの `---` の中（ビルド時）で呼ぶと、**ビルドした時刻の状態がHTMLに焼き付いて**、何日たっても「営業中」のままになります。そのため `Eigyo.astro` では、表と定休日だけをビルド時に作り、「営業中」は `<script>`（ブラウザ）で判定して1分ごとに更新しています。

- Astro は属性のない `<script>` をバンドルするので、`'eigyo'` や `shop.js` をそのまま `import` できます。
- `<Eigyo />` を1ページに複数置いても、スクリプトは1回だけ読み込まれ、すべての表示を更新します。
- View Transitions（`<ClientRouter />`）を使っている場合は、ページ遷移後にも実行されるよう `document.addEventListener('astro:page-load', render)` に変えてください。

### JSON-LD は月に1回以上ビルドし直す

`toJsonLdScript()` は、祝日・臨時休業・短縮営業など「いつもと違う日」を**ビルドした日から60日分**だけ出力します。静的サイトのまま放っておくと、そのうち特別な日が入らなくなるので、**月に1回以上は自動で再ビルド**してください。

例: Cloudflare Pages の Deploy Hook を GitHub Actions から毎月1日に呼ぶ（Deploy Hook の URL はリポジトリの Secrets に `CF_DEPLOY_HOOK` として保存）

```yaml
# .github/workflows/rebuild.yml
name: 月1回の再ビルド
on:
  schedule:
    - cron: '0 18 1 * *'  # 毎月1日 18:00 UTC（日本時間では2日 3:00）
  workflow_dispatch:
jobs:
  rebuild:
    runs-on: ubuntu-latest
    steps:
      - run: curl -fsS -X POST "$HOOK"
        env:
          HOOK: ${{ secrets.CF_DEPLOY_HOOK }}
```

GitHub Pages や Netlify、Vercel でも、同じように定期実行でビルドし直せます。

### HTML のエスケープ

`toJsonLdScript()` は `<` を `<` にエスケープ済みなので、`<Fragment set:html={…} />` でそのまま埋め込めます。代わりに `<script type="application/ld+json" set:html={JSON.stringify(toJsonLd(shop, …))} />` と書く場合は、店名などに `</script>` が入ると壊れるので、`.replace(/</g, '\\u003c')` を付けてください。

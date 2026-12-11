# Next.js（App Router）で使う例

Next.js の App Router で、構造化データ（JSON-LD）と営業時間の表をサーバーで出し、「営業中」をブラウザで表示する例です。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `lib/shop.js` | 店舗の営業情報と JSON-LD 用の店舗情報（ここだけ書き換えればOK） |
| `app/page.jsx` | サーバーコンポーネント。JSON-LD・営業時間の表・定休日を出力。`revalidate = 86400` で1日1回作り直す |
| `components/OpenStatus.jsx` | `'use client'` の「営業中」表示。1分ごとに更新 |

`app/layout.jsx` などは省略しています。既存のプロジェクトに3つのファイルをコピーして使ってください（`npm install eigyo` が必要です）。TypeScript なら拡張子を `.tsx` / `.ts` に変えるだけで動きます（型は eigyo に同梱）。

## 注意点

### ハイドレーションのずれを防ぐ

「営業中」の文言は時刻で変わるので、サーバーで描画した時刻とブラウザで描画した時刻がずれると、React のハイドレーションエラーになります。`OpenStatus.jsx` では、**サーバーと最初の描画ではプレースホルダーを出し、`useEffect` の中（ブラウザ）で判定**しています。`useState(() => describeStatus(shop))` のように初期値で判定するとずれるので避けてください。

### `revalidate` で JSON-LD を新しく保つ

`toJsonLd()` は祝日・臨時休業など「いつもと違う日」を、**生成した日から60日分**だけ出力します。静的生成のままだと古くなるので、`export const revalidate = 86400`（1日）で作り直しています。完全に静的書き出し（`output: 'export'`）にする場合は、月に1回以上は再ビルドしてください。

### `shop` は props で渡さず、それぞれ import する

`defineBusiness()` の戻り値をサーバーコンポーネントから props でクライアントコンポーネントに渡すと、シリアライズでうまく動かないことがあります。サーバー側もクライアント側も `lib/shop.js` から import してください。

### その他

- サーバー（Vercel など）のタイムゾーンが UTC でも、お店のタイムゾーン（既定は日本時間）で判定されるので問題ありません。
- JSON-LD は Next.js のドキュメントどおり、`<script type="application/ld+json">` をページの中に出しています。`<` は `<` にエスケープしてから `dangerouslySetInnerHTML` に入れてください。

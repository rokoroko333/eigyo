# コントリビュートの手引き

ありがとうございます！小さな修正でも大歓迎です。

## 開発

```sh
git clone https://github.com/rokoroko333/eigyo.git
cd eigyo
npm test          # Node.js 20 以上。依存パッケージのインストールは不要です
npm run example
```

## こんな貢献を歓迎しています

- 祝日の誤りや法改正への対応（出典のURLを添えてください）
- 実在のお店でよくある営業ルールで、まだ書けないもの（Issue で例を教えてください）
- `describeStatus` の文言の改善、英語など他言語の文言
- ドキュメント、Astro / Next.js / WordPress などでの使い方の例

## 毎年2月の祝日更新

内閣府は毎年2月に翌年の祝日を発表します（[国民の祝日について](https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html)）。発表されたら次の3つを更新してください。

1. `test/fixtures/cao-holidays-2020-2027.json` に翌年の日付を足す（ファイル名の年も更新）
2. `src/holidays.js` の `CONFIRMED_THROUGH` を翌年にする
3. `npm test` が通ることを確かめる。計算と発表が食い違ったら Issue にしてください

## Issue の書き方

Issue を作るときは、目的に合ったテンプレート（不具合の報告／祝日の誤り・法改正／書けない営業ルール・機能の提案）を選んでください。設定と日時（オフセット付き）があると、すぐに再現できます。お店の名前・住所など公開したくない情報は書かないでください。

## Pull Request のお願い

- 動作を変えるときはテストを追加してください（`test/` 以下、`node:test` を使用）
- 1つの PR では1つの変更にしてください
- 日本語・英語どちらで書いても大丈夫です / English is welcome too.

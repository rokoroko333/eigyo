# コントリビュートの手引き

ありがとうございます！小さな修正でも大歓迎です。

## 開発

```sh
git clone https://github.com/YOUR_GITHUB_NAME/eigyo.git
cd eigyo
npm test          # Node.js 18 以上。依存パッケージのインストールは不要です
npm run example
```

## こんな貢献を歓迎しています

- 祝日の誤りや法改正への対応（出典のURLを添えてください）
- 実在のお店でよくある営業ルールで、まだ書けないもの（Issue で例を教えてください）
- `describeStatus` の文言の改善、英語など他言語の文言
- ドキュメント、Astro / Next.js / WordPress などでの使い方の例

## Pull Request のお願い

- 動作を変えるときはテストを追加してください（`test/` 以下、`node:test` を使用）
- 1つの PR では1つの変更にしてください
- 日本語・英語どちらで書いても大丈夫です / English is welcome too.

# デモページ / Demo page

`index.html` は、営業時間の文章を入れると「営業中」の表示・営業時間の表・営業カレンダー・構造化データ（JSON-LD）・貼るコードを出すデモです。ライブラリは jsDelivr の公開版（`eigyo@0.2.0`）から読み込みます。

`index.html` is an in-browser playground: paste Japanese business-hours text and see the status label, hours table, calendar, JSON-LD and embed code. It loads the published package from jsDelivr.

## 見る方法 / How to view

- ローカル: このフォルダで `npx serve .` などを実行して開く（ファイルを直接開くとモジュールが読み込めないブラウザがあります）
- GitHub Pages: リポジトリの Settings → Pages で「Deploy from a branch」、ブランチ `main`、フォルダ `/docs` を選ぶと `https://rokoroko333.github.io/eigyo/` で公開されます

`?text=` で文章を、`?locale=en` で英語表示を指定できます（例: `?text=平日9:00〜18:00 土日祝休み&locale=en`）。

新しいバージョンを公開したら、`index.html` の `VERSION` を更新してください。

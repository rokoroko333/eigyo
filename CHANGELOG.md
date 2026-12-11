# Changelog

## 0.2.0

### 追加

- **ラストオーダー**: 営業時間の後ろに `LO21:30`（`'17:00-22:00 LO21:30'`）、または `lastOrder: 30`（閉店の30分前）。`describeStatus` は「営業中（22:00まで・L.O. 21:30）」「ラストオーダー終了」、表は「17:00〜22:00（L.O. 21:30）」。`getStatus().current.lastOrderPassed`
- **季節ごとの営業時間** `seasons`: `MM-DD`（毎年、年をまたいでも可）か `YYYY-MM-DD`（その年だけ）で期間を指定。`weekly` は書いた曜日だけ置き換え（休む曜日は `null`）、`closedDays` は全体を置き換え。`to: '02-28'` はうるう年の 2/29 も含む。`DaySchedule.season`、`weeklyTable` / `formatClosedDays` の `date` オプション
- **毎月◯日の定休日**: `closedDays` に `'day-15'`（毎月15日）、`'day-last'`（毎月末日）
- **英語表示** `locale: 'en'`: `describeStatus` / `weeklyTable` / `formatClosedDays` / `formatPeriods`、祝日の英語名（`getHolidays(year, { locale: 'en' })`、`HOLIDAY_NAMES_EN`）、`special` の `noteEn`
- **営業時間の文章の読み取り** `parseHoursText(text)` → `{ config, warnings, unparsed }`
- **営業カレンダー** `calendarWeeks(biz, year, month, { startOn })`
- **貼るだけの表示部品** `<eigyo-hours>`（`import 'eigyo/element'` または CDN の `src/element.js`）
- **コマンド** `npx eigyo`（`parse` / `check` / `status` / `jsonld` / `calendar` / `holidays`）
- JSON-LD に `id`（`@id`）・`description`・`email`・`logo`・`sameAs`
- 使い方の例: Astro・Next.js・WordPress・営業カレンダー

### 変更

- 定休日の説明文で、同じ曜日の第n曜日をまとめて書くように（「第2月曜日、最終月曜日」→「第2・最終月曜日」）。毎週休みの曜日は月曜始まりの順に並べます
- JSON-LD の毎週の営業時間は、出し始める日に有効な季節の時間を使います（`seasons` を使わない場合は変わりません）
- `closedDayOnHoliday` が `'open'` / `'next-day'` なのに定休日の曜日の営業時間がない（その祝日も休みになってしまう）とき、`console.warn` で知らせます
- `Period` に `lastOrder`、`DaySchedule` に `noteEn` と `season`、`closedDays` の各ルールに `day` が増えました

## 0.1.0

- 最初のリリース
- 祝日計算（2020〜2099年）
- 曜日別の営業時間、第n曜日の定休日、祝日の扱い、振替定休、深夜営業、臨時休業・臨時営業
- `describeStatus` による「営業中」表示の文言
- schema.org JSON-LD の生成（特別な日は Google のガイドラインに合わせ `openingHoursSpecification` に `validFrom` / `validThrough` 付きで出力）

0.x の間は、設定の意味が変わることがあります。変わるときはここに書きます。

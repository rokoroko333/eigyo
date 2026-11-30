# eigyo（営業）

日本のお店・会社のWebサイトのための、営業時間ライブラリです。

- **祝日を自動で計算**（振替休日・国民の休日・春分／秋分の日まで対応、2020〜2099年）
- **日本の店舗によくある定休日のルール**をそのまま書ける
  - 「毎週水曜」「第3火曜」「最終月曜」
  - 「祝日は休み」「祝日は日曜と同じ時間」
  - **「定休日が祝日の場合は営業し、翌日休み」**
- **深夜営業**（`17:00-26:00` や `17:00-翌2:00`）
- **年末年始・臨時休業・短縮営業**
- サイトにそのまま出せる文言：**「営業中（18:00まで）」「準備中（17:00から）」「次回営業：12月1日(火) 10:00〜」**
- **構造化データ（schema.org の JSON-LD）** を生成。祝日や臨時休業も Google のガイドラインの書き方（`validFrom` / `validThrough`）で自動で入ります

依存パッケージなし。Node.js 20 以上とブラウザで動きます（ES モジュールのみ。`import` で読み込んでください）。サーバーやブラウザのタイムゾーンに関係なく、お店のタイムゾーン（既定は日本時間）で判定します。

[English README](./README.en.md)

## インストール

```sh
npm install eigyo
```

npm を使わないサイトでは、CDN から直接読み込めます。

```html
<script type="module">
  import { defineBusiness, describeStatus } from 'https://cdn.jsdelivr.net/npm/eigyo@0.1.0/+esm';
</script>
```

## 使い方

### 1. 店舗の営業情報を書く

```js
import { defineBusiness } from 'eigyo';

const shop = defineBusiness({
  name: 'サンプルカフェ',
  weekly: {
    mon: '10:00-18:00',
    tue: '10:00-18:00',
    thu: '10:00-18:00',
    fri: ['10:00-15:00', '17:00-22:00'], // 中休みあり
    sat: '9:00-18:00',
    sun: '9:00-17:00',
    // 書かなかった曜日（ここでは水曜）は営業時間なし
  },
  closedDays: ['wed', '3rd-tue'],   // 定休日（毎週水曜と第3火曜）。振替定休の対象になるのはここに書いた日だけ
  closedDayOnHoliday: 'next-day',   // 定休日が祝日なら営業して翌日休み
  onHoliday: 'sunday',              // 祝日は日曜と同じ時間
  special: [
    { from: '2026-12-29', to: '2027-01-03', note: '年末年始休業' },
    { date: '2026-12-24', hours: '10:00-15:00', note: '短縮営業' },
  ],
});
```

### 2. 「営業中」を表示する

```js
import { describeStatus } from 'eigyo';

const { label, nextLabel } = describeStatus(shop);
// label     → "営業中（18:00まで）" / "準備中（17:00から）" /
//             "本日の営業は終了しました" / "本日は定休日です" /
//             "本日は休業（年末年始休業）です"
// nextLabel → "次回営業：12月1日(火) 10:00〜"（休業中のときだけ）
```

特定の時刻で判定したいときは `Date` かエポックミリ秒を渡します。文字列は実行環境によって解釈が変わるため受け付けません。

```js
describeStatus(shop, new Date('2026-12-24T13:00:00+09:00')); // オフセット（+09:00）を必ず付ける
```

細かい情報が欲しいときは `getStatus(shop)` を使います。`{ open, now, today, current, next, laterToday }` を返します（型は `index.d.ts` の `Status`）。

日をまたぐ営業（例: 木曜 18:00-26:00）の深夜の部分は、前日の営業として扱います。金曜を臨時休業にしても、金曜 1:00 は「営業中（2:00まで）」です。

静的サイト（Astro など）では、ビルド時ではなく**ブラウザで**実行してください。ビルド時に判定すると、ビルドした時刻の状態で固まってしまいます。サンプルは [`examples/status-widget.html`](./examples/status-widget.html) にあります。

### 3. 営業時間の表と定休日

```js
import { weeklyTable, formatClosedDays } from 'eigyo';

weeklyTable(shop);
// [{ label: '月', text: '10:00〜18:00', open: true, note: null },
//  { label: '火', text: '10:00〜18:00', open: true, note: '第3火曜日は定休日' },
//  { label: '水', text: '定休日', open: false, note: null }, …]

formatClosedDays(shop);
// "水曜日、第3火曜日（祝日の場合は翌日）"
```

### 4. 構造化データ（JSON-LD）

```js
import { toJsonLdScript } from 'eigyo';

const html = toJsonLdScript(shop, {
  type: 'CafeOrCoffeeShop', // Restaurant / Electrician / HomeAndConstructionBusiness など
  url: 'https://example.com',
  telephone: '04-0000-0000',
  address: { postalCode: '358-0000', region: '埼玉県', locality: '入間市', street: '豊岡1-1-1' },
});
// → <head> に入れる <script type="application/ld+json">…</script>
```

- 毎週の営業時間は曜日ごとにまとめて `openingHoursSpecification` に出力します。
- 祝日・第n曜日の定休日・臨時休業・短縮営業など「いつもと違う日」は、今日から60日分（`days` で変更可）を、`validFrom` / `validThrough` 付きで同じ `openingHoursSpecification` に入れます。これは [Google のガイドライン](https://developers.google.com/search/docs/appearance/structured-data/local-business)の書き方です。同じ時間の日が続くとき（年末年始など）は1つの期間にまとめます。
- schema.org の `specialOpeningHoursSpecification` に出したいときは `specialHoursProperty: 'specialOpeningHoursSpecification'` を指定してください。
- Google の LocalBusiness では `name` と `address` が必須です。どちらかがないと `console.warn` で知らせます。
- ビルド時に生成すると、特別な日はビルドした日から60日分しか入りません。**月に1回以上は再ビルド**してください。
- 構造化データを入れても、Google の検索結果にそのまま表示される保証はありません。営業時間は Google ビジネス プロフィールの設定が優先されることが多いので、そちらも合わせて更新してください。
- 日をまたぐ営業の翌日が休業日のとき、休業日は `00:00`〜`00:00`（終日休業）として出力されます。前日の深夜の部分まで休みと解釈される可能性があります。

### 5. 営業カレンダー・祝日

```js
import { getMonthSchedule, getDaySchedule, getHolidays, getHolidayName } from 'eigyo';

getMonthSchedule(shop, 2026, 12);  // その月の毎日の営業予定
getDaySchedule(shop, '2026-12-24');
// { date, weekday: 'thu', open: true, periods: [{ start: 600, end: 900 }],
//   reason: 'special', note: '短縮営業', holidayName: null }

getHolidays(2026);                 // [{ date: '2026-01-01', name: '元日' }, …]
getHolidayName('2026-09-22');      // '国民の休日'（内閣府の一覧では「休日」）
```

## 設定の書き方

| 項目 | 書き方 | 説明 |
| --- | --- | --- |
| `weekly` | `{ mon: '10:00-18:00', fri: ['11:00-14:00', '17:00-26:00'] }` | 曜日ごとの営業時間。区切りは `-` `〜` `～` のどれでも可。日付をまたぐときは `26:00` か `翌2:00` |
| `closedDays` | `['wed', '3rd-tue', 'last-mon']` | 定休日。`1st`〜`5th`、`last` で第n曜日 |
| `onHoliday` | `'weekly'`（既定）/ `'closed'` / `'sunday'` / `'saturday'` / `'10:00-15:00'` | 祝日の営業。`'sunday'` は日曜が `closedDays` の毎週の定休日なら祝日も休み |
| `closedDayOnHoliday` | `'closed'`（既定）/ `'open'` / `'next-day'` | 定休日が祝日に当たったとき。`'next-day'` は祝日に営業し、祝日明けの最初の日を休みにします（その日がもともと休みなら振替なし）。`onHoliday: 'closed'` とは同時に指定できません |
| `special` | `{ date, hours?, closed?, note? }` または `{ from, to, hours?, closed?, note? }` | 臨時休業・臨時営業。**`hours` を書かないと休業**になります。後に書いたものが優先 |
| `timeZone` | `'Asia/Tokyo'`（既定） | 夏時間のある地域は想定していません |

「定休日」は `closedDays` に書いてください。`weekly` に書かなかった曜日は「営業時間なし」として休みになりますが、振替定休（`next-day`）の対象にはなりません。

### その日の営業がどう決まるか

上から順に見て、最初に当てはまったものを使います。

| 順 | 条件 | 結果（`reason`） |
| --- | --- | --- |
| 1 | `special` に入っている日 | `special` の内容（`special`） |
| 2 | 定休日で、祝日でないか `closedDayOnHoliday: 'closed'` | 休み（`closedDay`） |
| 3 | `next-day` で、祝日の定休日が明けた最初の日（祝日の定休日に `special` がある場合は振り替えない） | 休み（`closedDayShifted`） |
| 4 | 祝日で、`onHoliday` が `'weekly'` 以外 | `onHoliday` の内容（`holiday`） |
| 5 | それ以外 | 毎週の営業時間（`weekly` / `weeklyClosed`） |

時刻の表示は `timeStyle` で変えられます：`'next'`（既定、`翌2:00`）、`'extended'`（`26:00`）。

## API 一覧

| 関数 | 説明 |
| --- | --- |
| `defineBusiness(config)` | 店舗の営業情報を作る。設定ミスはここで例外になります |
| `getStatus(biz, at?)` | いまの営業状況（`open`, `current`, `next` など）。`at` は `Date` かエポックミリ秒 |
| `describeStatus(biz, at?, { timeStyle? })` | 表示用の文言 `{ label, nextLabel, status }` |
| `getDaySchedule(biz, 'YYYY-MM-DD')` | その日の営業予定と理由（`reason`） |
| `getMonthSchedule(biz, year, month)` / `getSchedules(biz, from, days)` | 月ごと・n日分の営業予定 |
| `weeklyTable(biz, { startOn?, closedLabel?, timeStyle? })` | 曜日ごとの営業時間の表 |
| `formatClosedDays(biz)` | 定休日の説明文 |
| `formatPeriods(periods, { separator?, timeStyle?, dash? })` | `"10:00〜14:00 / 17:00〜翌2:00"` |
| `toJsonLd(biz, options)` / `toJsonLdScript(biz, options)` | 構造化データ（オブジェクト / `<script>` タグ） |
| `getHolidays(year)` / `getHolidayName(date)` / `isHoliday(date)` | 祝日 |
| `SUPPORTED_YEARS` / `CONFIRMED_THROUGH` | 祝日の対応範囲 / 内閣府が発表済みの最後の年 |
| `parsePeriod(input)` / `parsePeriods(input)` / `formatMinutes(min, style?)` / `formatDateJa(date)` | 時刻・日付の変換 |

## 祝日について

「国民の祝日に関する法律」に基づいて計算しています。2020〜2027年は内閣府の発表と一致することをテストで確かめています。

- 春分・秋分の日は計算式による予測値で、正式には前年2月の官報で決まります。発表済みの最後の年は `CONFIRMED_THROUGH`（現在 2027）で、それより後は予測値です。毎年2月に更新します。
- 対応範囲は 2020〜2099 年です。`getHolidays` / `getHolidayName` は範囲外の年で `RangeError` になります。営業判定（`getStatus` など）は範囲外の日を「祝日なし」として扱い、`console.warn` で1回だけ知らせます。
- 振替休日は `'振替休日'`、祝日に挟まれた休日は `'国民の休日'` という名前で返します（内閣府の一覧ではどちらも「休日」）。
- 法改正で祝日が変わった場合は、このライブラリの更新が必要です。お気づきの点があれば Issue でお知らせください。

## コントリビュート

Issue・Pull Request 歓迎です。[CONTRIBUTING.md](./CONTRIBUTING.md) を見てください。

## ライセンス

MIT

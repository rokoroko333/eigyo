# eigyo（営業）

[![CI](https://github.com/rokoroko333/eigyo/actions/workflows/ci.yml/badge.svg)](https://github.com/rokoroko333/eigyo/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/eigyo.svg)](https://www.npmjs.com/package/eigyo)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)

日本のお店・会社のWebサイトのための、営業時間ライブラリです。

- **祝日を自動で計算**（振替休日・国民の休日・春分／秋分の日まで対応、2020〜2099年）
- **日本の店舗によくある定休日のルール**をそのまま書ける
  - 「毎週水曜」「第3火曜」「最終月曜」
  - 「祝日は休み」「祝日は日曜と同じ時間」
  - **「定休日が祝日の場合は営業し、翌日休み」**
- **毎月◯日・月末の定休日**（「毎月15日」「末日休み」）
- **深夜営業**（`17:00-26:00` や `17:00-翌2:00`）と**ラストオーダー**（「L.O. 21:30」）
- **季節ごとの営業時間**（夏季営業、冬だけ火曜も休み など）
- **年末年始・臨時休業・短縮営業**
- サイトにそのまま出せる文言：**「営業中（18:00まで）」「準備中（17:00から）」「次回営業：12月1日(火) 10:00〜」**
- **構造化データ（schema.org の JSON-LD）** を生成。祝日や臨時休業も Google のガイドラインの書き方（`validFrom` / `validThrough`）で自動で入ります
- **英語表示**（「Open until 18:00」など、訪日客向けに）
- **いま書いてある営業時間の文章をそのまま読み取れる**（「平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休」→ 設定）
- **貼るだけで使える表示部品** `<eigyo-hours>`（WordPress のカスタムHTMLなど、ビルドの仕組みがないサイト向け）と**コマンド** `npx eigyo`

依存パッケージなし。Node.js 20 以上とブラウザで動きます（ES モジュールのみ。`import` で読み込んでください）。サーバーやブラウザのタイムゾーンに関係なく、お店のタイムゾーン（既定は日本時間）で判定します。

[English README](./README.en.md)（英語版にも使い方・設定・API をすべて載せています）

## インストール

```sh
npm install eigyo
```

npm を使わないサイトでは、CDN から直接読み込めます。

```html
<script type="module">
  import { defineBusiness, describeStatus } from 'https://cdn.jsdelivr.net/npm/eigyo@0.2.0/+esm';
</script>
```

いちばん手軽なのは、表示部品を貼る方法です（[貼るだけで使う](#貼るだけで使うeigyo-hours)）。

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/eigyo@0.2.0/src/element.js"></script>
<eigyo-hours text="平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休"></eigyo-hours>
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

### 5. ラストオーダー

```js
const izakaya = defineBusiness({
  weekly: {
    tue: ['11:30-14:00 LO13:30', '17:00-26:00 LO25:30'], // 営業時間の後ろに LO を書く
    // …
  },
  lastOrder: 30, // LO を書かなかった営業時間は「閉店の30分前」
});

describeStatus(izakaya).label;
// "営業中（14:00まで・L.O. 13:30）" → L.O. を過ぎると "営業中（14:00まで・ラストオーダー終了）"
weeklyTable(izakaya)[1].text; // "11:30〜14:00（L.O. 13:30） / 17:00〜翌2:00（L.O. 翌1:30）"
```

ラストオーダーは表示だけに使います（schema.org に対応する項目がないため JSON-LD には出しません）。

### 6. 季節ごとの営業時間

```js
const shop = defineBusiness({
  weekly: { /* 通常の営業時間 */ },
  closedDays: ['wed'],
  seasons: [
    // 毎年 7/15〜8/31 は夏季営業（無休・時間も長い）
    { from: '07-15', to: '08-31', name: '夏季営業', weekly: { mon: '10:00-20:00', /* … */ }, closedDays: [] },
    // 毎年 12/20〜2/10 は火曜も休み（年をまたいでも書けます）
    { from: '12-20', to: '02-10', name: '冬季', closedDays: ['tue', 'wed'] },
    // その年だけ（書いた曜日だけ変わる。休むなら null）
    { from: '2027-08-10', to: '2027-08-12', name: '工事のため短縮', weekly: { tue: '11:00-13:00', wed: null } },
  ],
});

getDaySchedule(shop, '2027-07-21').season; // { index: 0, name: '夏季営業', nameEn: null }
weeklyTable(shop, { date: '2027-08-01' });  // 夏の営業時間の表
```

- `weekly` は**書いた曜日だけ**置き換わります（季節中に休む曜日は `null`）。`closedDays` は書くと全体が置き換わります（`[]` で定休日なし）。
- `to: '02-28'` は、うるう年の 2/29 も含みます。
- 複数当てはまるときは後に書いたものが優先です。`special`（臨時休業など）は季節より優先です。
- JSON-LD は、出し始める日（既定は今日）に有効な季節の時間を毎週の営業時間として出し、季節が変わる日以降は `validFrom` / `validThrough` 付きで入れます。

### 7. 英語表示

```js
describeStatus(shop, new Date(), { locale: 'en' });
// { label: 'Open until 18:00', … } / 'Opens at 17:00' / 'Closed today (regular day off)' /
// 'Closed today (Culture Day)' / nextLabel: 'Next open: Tue, Dec 1, 10:00'
weeklyTable(shop, { locale: 'en' });     // [{ label: 'Mon', text: '10:00–18:00', note: 'Closed on the 3rd Tuesday' }, …]
formatClosedDays(shop, { locale: 'en' }); // 'Wednesdays, the 3rd Tuesday (moved to the next day if a public holiday)'
getHolidays(2027, { locale: 'en' });      // [{ date: '2027-01-01', name: "New Year's Day" }, …]
```

臨時休業などの理由を英語でも出したいときは、`special` に `noteEn` を書いてください（例: `{ from: '2026-12-29', to: '2027-01-03', note: '年末年始休業', noteEn: 'New Year holidays' }`）。

### 8. 営業時間の文章から設定を作る

サイトや Google ビジネス プロフィールに書いてある文章を、そのまま設定に変換できます。

```js
import { parseHoursText, defineBusiness } from 'eigyo';

const { config, warnings, unparsed } = parseHoursText(
  '11:30〜14:00（L.O.13:30）、17:00〜22:00（L.O.21:30） 月曜定休（祝日の場合は翌日）',
);
const shop = defineBusiness({ name: 'サンプル食堂', ...config });
```

- `warnings` は推測したことや設定できなかったこと（「不定休」「年末年始」など）、`unparsed` は読み取れなかった部分です。黙って捨てることはしません。
- 「月〜金」「平日」「土日祝」「月・水・金」、全角数字、「9時半」「午後6時」「翌2時」、「第2・第4火曜」「毎月15日」「月末」、「L.O.」「最終受付」などに対応しています。
- 完全ではありません。結果は `npx eigyo check` などで確かめてから使ってください。

### 9. 営業カレンダー・祝日

```js
import { getMonthSchedule, getDaySchedule, getHolidays, getHolidayName } from 'eigyo';

getMonthSchedule(shop, 2026, 12);  // その月の毎日の営業予定
getDaySchedule(shop, '2026-12-24');
// { date, weekday: 'thu', open: true, periods: [{ start: 600, end: 900 }],
//   reason: 'special', note: '短縮営業', holidayName: null }

getHolidays(2026);                 // [{ date: '2026-01-01', name: '元日' }, …]
getHolidayName('2026-09-22');      // '国民の休日'（内閣府の一覧では「休日」）

calendarWeeks(shop, 2026, 12);     // 週ごとの7列の行（前後の月は null）。startOn: 'mon' で月曜始まり
```

カレンダーの表示例は [`examples/vanilla-calendar/`](./examples/vanilla-calendar/) にあります。

## 貼るだけで使う（`<eigyo-hours>`）

WordPress の「カスタムHTML」ブロックなど、ビルドの仕組みがないサイトでも、貼るだけで「営業中」表示と営業時間の表が出ます。

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/eigyo@0.2.0/src/element.js"></script>

<!-- いま書いてある営業時間の文章をそのまま使う -->
<eigyo-hours text="平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休"></eigyo-hours>

<!-- 細かく書きたいときは JSON で。jsonld を書くと構造化データも <head> に入れます -->
<eigyo-hours show="status next" locale="en">
  <script type="application/json">
    { "weekly": { "mon": "10:00-18:00", "tue": "10:00-18:00" }, "closedDays": ["wed"],
      "jsonld": { "type": "Store", "name": "サンプル商店", "address": "埼玉県入間市" } }
  </script>
</eigyo-hours>
```

- `show` で出す部品を選べます：`status`（営業中など）`next`（次回営業）`table`（営業時間の表）`closed`（定休日）。既定は全部。
- Shadow DOM を使わないので、サイトの CSS で見た目を変えられます（`.eigyo-status[data-open="true"]`、`.eigyo-table`、`.eigyo-next`、`.eigyo-closed`）。
- 表示は1分ごとに更新されます。文章の読み取りで推測したことはブラウザのコンソールに出ます。
- JavaScript で入れた構造化データは、検索エンジンによっては読まれないことがあります。確実にしたいときは `npx eigyo jsonld` で作った `<script>` を `<head>` に直接貼ってください。

npm で入れた場合は `import 'eigyo/element';` で登録されます。

## コマンド（`npx eigyo`）

```sh
npx eigyo parse "平日 9:00〜18:00 土日祝休み"   # 文章 → 設定（JSON）
npx eigyo check shop.json                      # 営業時間の表と定休日で確かめる
npx eigyo status shop.json --at 2026-12-24T13:00+09:00
npx eigyo jsonld shop.json --script            # <head> に貼る <script type="application/ld+json">
npx eigyo calendar shop.json 2026-12           # 休業日に x を付けたカレンダー
npx eigyo holidays 2027 --locale en
```

設定ファイルは `defineBusiness()` に渡す設定の JSON（または `export default` する `.js` / `.mjs`）です。`"jsonld"` キーに `toJsonLd()` のオプションを書けます。

```json
{
  "name": "サンプルカフェ",
  "weekly": { "mon": "10:00-18:00", "tue": "10:00-18:00", "thu": "10:00-18:00" },
  "closedDays": ["wed"],
  "jsonld": { "type": "CafeOrCoffeeShop", "url": "https://example.com", "address": "埼玉県入間市" }
}
```

静的なサイトでは、`npx eigyo jsonld shop.json --script` の出力を月に1回貼り直すか、ビルドのときに実行してください。

## フレームワークでの使い方

- [ブラウザで試せるデモ](./docs/)（営業時間の文章 → 営業中表示・表・カレンダー・JSON-LD）
- [Astro](./examples/astro/)
- [Next.js（App Router）](./examples/nextjs/)
- [WordPress](./examples/wordpress/)
- [営業カレンダー（HTML だけ）](./examples/vanilla-calendar/)

## 設定の書き方

| 項目 | 書き方 | 説明 |
| --- | --- | --- |
| `weekly` | `{ mon: '10:00-18:00', fri: ['11:00-14:00', '17:00-26:00'] }` | 曜日ごとの営業時間。区切りは `-` `〜` `～` のどれでも可。日付をまたぐときは `26:00` か `翌2:00` |
| `closedDays` | `['wed', '3rd-tue', 'last-mon', 'day-15', 'day-last']` | 定休日。`1st`〜`5th`、`last` で第n曜日。`day-15` で毎月15日、`day-last` で毎月末日 |
| `onHoliday` | `'weekly'`（既定）/ `'closed'` / `'sunday'` / `'saturday'` / `'10:00-15:00'` | 祝日の営業。`'sunday'` は日曜が `closedDays` の毎週の定休日なら祝日も休み |
| `closedDayOnHoliday` | `'closed'`（既定）/ `'open'` / `'next-day'` | 定休日が祝日に当たったとき。`'next-day'` は祝日に営業し、祝日明けの最初の日を休みにします（その日がもともと休みなら振替なし）。`onHoliday: 'closed'` とは同時に指定できません |
| `special` | `{ date, hours?, closed?, note?, noteEn? }` または `{ from, to, … }` | 臨時休業・臨時営業。**`hours` を書かないと休業**になります。後に書いたものが優先 |
| `seasons` | `{ from: '07-15', to: '08-31', weekly?, closedDays?, name? }` | 季節ごとの営業時間。`MM-DD` は毎年、`YYYY-MM-DD` はその年だけ |
| `lastOrder` | `30` | ラストオーダー（閉店の何分前か）。営業時間に `LO21:30` と書いたものが優先 |
| `timeZone` | `'Asia/Tokyo'`（既定） | 夏時間のある地域は想定していません |

「定休日」は `closedDays` に書いてください。`weekly` に書かなかった曜日は「営業時間なし」として休みになりますが、振替定休（`next-day`）の対象にはなりません。

`closedDayOnHoliday` が `'open'` か `'next-day'` のときは、**定休日の曜日にも `weekly` で営業時間を書いてください**（祝日に営業する時間になります。表などの表示は定休日のままです）。書いていないと、その祝日も休みになります（`defineBusiness` が `console.warn` で知らせます）。

### その日の営業がどう決まるか

上から順に見て、最初に当てはまったものを使います。

| 順 | 条件 | 結果（`reason`） |
| --- | --- | --- |
| 1 | `special` に入っている日 | `special` の内容（`special`） |
| ― | （以下は、その日に `seasons` が当てはまればその季節の `weekly` / `closedDays` で判定） | |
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
| `describeStatus(biz, at?, { timeStyle?, locale? })` | 表示用の文言 `{ label, nextLabel, status }` |
| `getDaySchedule(biz, 'YYYY-MM-DD')` | その日の営業予定と理由（`reason`） |
| `getMonthSchedule(biz, year, month)` / `getSchedules(biz, from, days)` | 月ごと・n日分の営業予定 |
| `weeklyTable(biz, { startOn?, closedLabel?, timeStyle?, locale?, date?, lastOrder? })` | 曜日ごとの営業時間の表 |
| `formatClosedDays(biz, { locale?, date? })` | 定休日の説明文 |
| `formatPeriods(periods, { separator?, timeStyle?, dash?, locale?, lastOrder? })` | `"10:00〜14:00 / 17:00〜翌2:00"` |
| `calendarWeeks(biz, year, month, { startOn? })` | 月の営業カレンダー（週ごとの7列の行） |
| `parseHoursText(text)` | 営業時間の文章 → `{ config, warnings, unparsed }` |
| `toJsonLd(biz, options)` / `toJsonLdScript(biz, options)` | 構造化データ（オブジェクト / `<script>` タグ） |
| `getHolidays(year, { locale? })` / `getHolidayName(date, { locale? })` / `isHoliday(date)` | 祝日（`locale: 'en'` で英語名） |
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

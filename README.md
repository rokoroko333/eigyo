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
- Google 向けの **構造化データ（schema.org の JSON-LD）** を生成。祝日や臨時休業も `specialOpeningHoursSpecification` に自動で入ります

依存パッケージなし。Node.js 18 以上とブラウザで動きます。サーバーやブラウザのタイムゾーンに関係なく、日本時間で判定します。

[English README](./README.en.md)

## インストール

```sh
npm install eigyo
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
    // 書かなかった曜日（ここでは水曜）は休み
  },
  closedDays: ['wed', '3rd-tue'],   // 毎週水曜と第3火曜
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

静的サイト（Astro など）では、ビルド時ではなく**ブラウザで**実行してください。ビルド時に判定すると、ビルドした時刻の状態で固まってしまいます。サンプルは [`examples/status-widget.html`](./examples/status-widget.html) にあります。

### 3. 営業時間の表と定休日

```js
import { weeklyTable, formatClosedDays } from 'eigyo';

weeklyTable(shop);
// [{ label: '月', text: '10:00〜18:00', open: true }, …, { label: '水', text: '定休日', open: false }, …]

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

毎週の営業時間は曜日ごとにまとめて `openingHoursSpecification` に、祝日・第n曜日の定休日・臨時休業・短縮営業など「いつもと違う日」は、今日から60日分（`days` で変更可）を `specialOpeningHoursSpecification` に出力します。こちらはビルド時に生成して問題ありませんが、定期的にサイトを再ビルドすると先の予定まで反映されます。

### 5. 営業カレンダー・祝日

```js
import { getMonthSchedule, getDaySchedule, getHolidays, getHolidayName } from 'eigyo';

getMonthSchedule(shop, 2026, 12);  // その月の毎日の営業予定
getDaySchedule(shop, '2026-12-24');
// { date, weekday: 'thu', open: true, periods: [{ start: 600, end: 900 }],
//   reason: 'special', note: '短縮営業', holidayName: null }

getHolidays(2026);                 // [{ date: '2026-01-01', name: '元日' }, …]
getHolidayName('2026-09-22');      // '国民の休日'
```

## 設定の書き方

| 項目 | 書き方 | 説明 |
| --- | --- | --- |
| `weekly` | `{ mon: '10:00-18:00', fri: ['11:00-14:00', '17:00-26:00'] }` | 曜日ごとの営業時間。区切りは `-` `〜` `～` のどれでも可。日付をまたぐときは `26:00` か `翌2:00` |
| `closedDays` | `['wed', '3rd-tue', 'last-mon']` | 定休日。`1st`〜`5th`、`last` で第n曜日 |
| `onHoliday` | `'weekly'`（既定）/ `'closed'` / `'sunday'` / `'saturday'` / `'10:00-15:00'` | 祝日の営業 |
| `closedDayOnHoliday` | `'closed'`（既定）/ `'open'` / `'next-day'` | 定休日が祝日に当たったとき |
| `special` | `{ date, hours?, note? }` または `{ from, to, hours?, note? }` | 臨時休業（`hours` なし）・臨時営業。後に書いたものが優先 |
| `timeZone` | `'Asia/Tokyo'`（既定） | |

優先順位は「`special` → 定休日 → 振替の定休日 → 祝日 → 毎週の営業時間」です。

時刻の表示は `timeStyle` で変えられます：`'next'`（既定、`翌2:00`）、`'extended'`（`26:00`）。

## 祝日について

「国民の祝日に関する法律」に基づいて計算しています。春分・秋分の日は計算式による予測値で、正式には前年2月の官報で決まります。法改正で祝日が変わった場合は、このライブラリの更新が必要です。お気づきの点があれば Issue でお知らせください。

## コントリビュート

Issue・Pull Request 歓迎です。[CONTRIBUTING.md](./CONTRIBUTING.md) を見てください。

## ライセンス

MIT

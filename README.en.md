# eigyo

[![CI](https://github.com/rokoroko333/eigyo/actions/workflows/ci.yml/badge.svg)](https://github.com/rokoroko333/eigyo/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/eigyo.svg)](https://www.npmjs.com/package/eigyo)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)

Business hours for Japanese shop and company websites. *Eigyō* (営業) means "open for business".

Small shops in Japan follow rules that generic opening-hours libraries cannot express: "closed every Wednesday and the 3rd Tuesday", "if the regular closing day is a public holiday, we open and close the next day instead", "open until 2 a.m. (written `26:00`)", "last order 30 minutes before closing". eigyo understands these rules, computes Japanese public holidays itself, and turns one config into an "open now" label, an hours table, a business calendar and schema.org JSON-LD for search engines.

- **Japanese public holidays** computed automatically (substitute holidays, sandwiched "national holidays", equinox days; 2020–2099), checked against the Cabinet Office list for 2020–2027
- **Closing-day rules common in Japan**: every Wednesday, 3rd Tuesday, last Monday, closed on holidays, and *"if the regular closing day is a holiday, open that day and close the next day instead"*
- **Day-of-month closures**: "closed on the 15th", "closed on the last day of the month"
- **Late-night hours** such as `17:00-26:00` or `17:00-翌2:00`, and **last orders** (`'17:00-22:00 LO21:30'` or `lastOrder: 30`)
- **Seasonal hours**: summer hours, extra closing days in winter, one-off periods
- **New Year closures, temporary closures and short hours**
- Ready-to-display labels in **Japanese and English**: "営業中（18:00まで）" / "Open until 18:00 · last order 17:30", next opening time, holiday names
- **schema.org JSON-LD** for search engines. Holidays and special days are added with `validFrom` / `validThrough`, as in Google's guidelines
- **Reads the hours text shops already have**: `parseHoursText('平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休')` returns a config, plus warnings and the parts it could not read
- **Drop-in `<eigyo-hours>` element** for sites without a build step (WordPress "Custom HTML" blocks etc.), and a **CLI** (`npx eigyo parse | check | status | jsonld | calendar | holidays`)

Zero dependencies. ES modules only (use `import`). Works in Node.js 20+ and browsers. TypeScript types are included. Status is evaluated in the business's `timeZone` (default `Asia/Tokyo`), regardless of the server or browser time zone.

[日本語の README](./README.md)

## Install

```sh
npm install eigyo
```

Without npm, import it from a CDN:

```html
<script type="module">
  import { defineBusiness, describeStatus } from 'https://cdn.jsdelivr.net/npm/eigyo@0.2.0/+esm';
</script>
```

The quickest way is the drop-in element ([see below](#drop-in-element-eigyo-hours)):

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/eigyo@0.2.0/src/element.js"></script>
<eigyo-hours locale="en" text="平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休"></eigyo-hours>
```

## Quick start

```js
import { defineBusiness, describeStatus, formatClosedDays, toJsonLdScript } from 'eigyo';

const shop = defineBusiness({
  name: 'Sample Cafe',
  weekly: {
    mon: '10:00-18:00',
    tue: '10:00-18:00',
    thu: '10:00-18:00',
    fri: ['10:00-15:00', '17:00-22:00'], // a break in the middle of the day
    sat: '9:00-18:00',
    sun: '9:00-17:00',
    // weekdays you leave out (Wednesday here) have no hours
  },
  closedDays: ['wed', '3rd-tue'], // regular closing days: every Wednesday and the 3rd Tuesday
  closedDayOnHoliday: 'next-day', // if a closing day is a public holiday, open and close the next day
  onHoliday: 'sunday',            // on public holidays, open the same hours as Sunday
  special: [
    { from: '2026-12-29', to: '2027-01-03', note: '年末年始休業', noteEn: 'New Year holidays' },
    { date: '2026-12-24', hours: '10:00-15:00', note: '短縮営業', noteEn: 'Short hours' },
  ],
});

describeStatus(shop).label;                               // "営業中（18:00まで）"
describeStatus(shop, new Date(), { locale: 'en' }).label; // "Open until 18:00"
formatClosedDays(shop, { locale: 'en' });
// "Wednesdays, the 3rd Tuesday (moved to the next day if a public holiday)"
toJsonLdScript(shop, { type: 'CafeOrCoffeeShop', url: 'https://example.com', address: 'Tokyo, Japan' });
```

## Usage

### "Open now" labels

```js
import { describeStatus } from 'eigyo';

const { label, nextLabel } = describeStatus(shop, new Date(), { locale: 'en' });
// label     → "Open until 18:00" / "Opens at 17:00" / "Closed for today" /
//             "Closed today (regular day off)" / "Closed today (New Year holidays)" /
//             "Closed today (Labor Thanksgiving Day)"
// nextLabel → "Next open: Mon, Jan 4, 10:00" (only while closed)
```

Leave out `locale` for Japanese labels: "営業中（18:00まで）", "準備中（17:00から）", "本日は定休日です", "次回営業：1月4日(月) 10:00〜".

Pass the time as a `Date` or epoch milliseconds. Strings are rejected because their meaning depends on the runtime:

```js
describeStatus(shop, new Date('2026-12-24T13:00:00+09:00')); // always include the offset
```

For the raw data, `getStatus(shop)` returns `{ open, now, today, current, next, laterToday }` (see the `Status` type in `index.d.ts`).

The after-midnight part of a late-night period (for example Thursday `18:00-26:00`) belongs to the day it started. If Friday is a temporary closure, Friday 1:00 a.m. is still "Open until 2:00".

On static sites (Astro and the like), run the status code **in the browser**, not at build time, or the label is frozen at the moment of the build. See [`examples/status-widget.html`](./examples/status-widget.html).

### Hours table and closing days

```js
import { weeklyTable, formatClosedDays } from 'eigyo';

weeklyTable(shop, { locale: 'en' });
// [{ weekday: 'mon', label: 'Mon', text: '10:00–18:00', open: true, note: null },
//  { weekday: 'tue', label: 'Tue', text: '10:00–18:00', open: true, note: 'Closed on the 3rd Tuesday' },
//  { weekday: 'wed', label: 'Wed', text: 'Closed', open: false, note: null }, …]

formatClosedDays(shop);                   // "水曜日、第3火曜日（祝日の場合は翌日）"
formatClosedDays(shop, { locale: 'en' }); // "Wednesdays, the 3rd Tuesday (moved to the next day if a public holiday)"
```

### Structured data (JSON-LD)

```js
import { toJsonLd, toJsonLdScript } from 'eigyo';

const html = toJsonLdScript(shop, {
  type: 'CafeOrCoffeeShop', // Restaurant / Store / Electrician / HomeAndConstructionBusiness …
  url: 'https://example.com',
  telephone: '+81-4-0000-0000',
  address: { postalCode: '358-0000', region: '埼玉県', locality: '入間市', street: '豊岡1-1-1' },
});
// → <script type="application/ld+json">…</script> for your <head>
```

Weekly hours are grouped by time. Days that differ from the usual week (public holidays, the 3rd Tuesday, closures, short hours) are added for the next 60 days with `validFrom` / `validThrough`. The `openingHoursSpecification` of `toJsonLd(shop, { …, from: '2026-12-20', days: 20 })` (Dec 30 is missing from the closure because it is a Wednesday, a regular closing day):

```json
[
  { "@type": "OpeningHoursSpecification", "dayOfWeek": ["Sunday"], "opens": "09:00", "closes": "17:00" },
  { "@type": "OpeningHoursSpecification", "dayOfWeek": ["Monday", "Tuesday", "Thursday"], "opens": "10:00", "closes": "18:00" },
  { "@type": "OpeningHoursSpecification", "dayOfWeek": ["Friday"], "opens": "10:00", "closes": "15:00" },
  { "@type": "OpeningHoursSpecification", "dayOfWeek": ["Friday"], "opens": "17:00", "closes": "22:00" },
  { "@type": "OpeningHoursSpecification", "dayOfWeek": ["Saturday"], "opens": "09:00", "closes": "18:00" },
  { "@type": "OpeningHoursSpecification", "opens": "10:00", "closes": "15:00", "validFrom": "2026-12-24", "validThrough": "2026-12-24" },
  { "@type": "OpeningHoursSpecification", "opens": "00:00", "closes": "00:00", "validFrom": "2026-12-29", "validThrough": "2026-12-29" },
  { "@type": "OpeningHoursSpecification", "opens": "00:00", "closes": "00:00", "validFrom": "2026-12-31", "validThrough": "2027-01-03" }
]
```

- This follows [Google's local business guidelines](https://developers.google.com/search/docs/appearance/structured-data/local-business). Use `specialHoursProperty: 'specialOpeningHoursSpecification'` if you prefer that schema.org property. Runs of days with the same hours are merged into one range.
- Google requires `name` and `address` for LocalBusiness; eigyo warns with `console.warn` when either is missing.
- Other options: `days` (default 60), `from`, `id` (`@id`), `description`, `telephone`, `email`, `image`, `logo`, `sameAs`, `priceRange`, `geo`, `extra` (merged as is), `pretty` (`toJsonLdScript` only).
- If you generate the JSON-LD at build time, special days only cover 60 days from the build. **Rebuild at least once a month.**
- Structured data does not guarantee what Google shows. Keep your Google Business Profile hours up to date too.
- Last orders are display-only; schema.org has no property for them.

### Last orders

```js
const izakaya = defineBusiness({
  weekly: {
    tue: ['11:30-14:00 LO13:30', '17:00-26:00 LO25:30'], // write LO after the period
    // …
  },
  lastOrder: 30, // periods without LO: last order 30 minutes before closing
});

describeStatus(izakaya, new Date(), { locale: 'en' }).label;
// "Open until 14:00 · last order 13:30" → after 13:30: "Open until 14:00 · last orders taken"
```

### Seasonal hours

```js
const shop = defineBusiness({
  weekly: { /* usual hours */ },
  closedDays: ['wed'],
  seasons: [
    // every year from Jul 15 to Aug 31: summer hours, no closing day
    { from: '07-15', to: '08-31', name: '夏季営業', nameEn: 'Summer hours', weekly: { mon: '10:00-20:00', /* … */ }, closedDays: [] },
    // every year from Dec 20 to Feb 10: also closed on Tuesdays (ranges may cross the new year)
    { from: '12-20', to: '02-10', name: '冬季', closedDays: ['tue', 'wed'] },
    // one year only; only the weekdays you write change (null closes that weekday)
    { from: '2027-08-10', to: '2027-08-12', name: '工事のため短縮', weekly: { tue: '11:00-13:00', wed: null } },
  ],
});
```

- `weekly` in a season replaces **only the weekdays you write**. `closedDays`, if written, replaces the whole list (`[]` for none).
- `to: '02-28'` includes Feb 29 in leap years. When seasons overlap, the later one wins. `special` days win over seasons.

### Parse existing hours text

Most shops already have their hours written in Japanese on their site or Google Business Profile. `parseHoursText` turns that text into a config and tells you what it guessed and what it could not read. It never drops text silently.

```js
import { parseHoursText, defineBusiness } from 'eigyo';

const { config, warnings, unparsed } = parseHoursText('平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休');
// config → {
//   weekly: { mon: '10:00-19:00', tue: '10:00-19:00', thu: '10:00-19:00', fri: '10:00-19:00',
//             sat: '10:00-18:00', sun: '10:00-18:00' },
//   closedDays: ['wed'],
//   onHoliday: 'sunday',
// }
// warnings → []  (what it guessed or could not set, e.g. 不定休 "irregular closing days")
// unparsed → []  (parts it could not read)

const shop = defineBusiness({ name: 'Sample Shop', ...config });
```

It understands day ranges (月〜金, 平日, 土日祝, 月・水・金), full-width digits, 9時半 / 午後6時 / 翌2時, 第2・第4火曜, 毎月15日, 月末, L.O., 最終受付 and more. It is not perfect: check the result with `npx eigyo check` before you use it.

### Business calendar and holidays

```js
import { getMonthSchedule, getDaySchedule, calendarWeeks, getHolidays, getHolidayName } from 'eigyo';

getMonthSchedule(shop, 2026, 12); // the schedule for every day of the month
getDaySchedule(shop, '2026-12-24');
// { date: '2026-12-24', weekday: 'thu', open: true, periods: [{ start: 600, end: 900 }],
//   reason: 'special', note: '短縮営業', noteEn: 'Short hours', holidayName: null, season: null }

calendarWeeks(shop, 2026, 12, { startOn: 'mon' }); // rows of 7 days (null outside the month)

getHolidays(2027, { locale: 'en' }); // [{ date: '2027-01-01', name: "New Year's Day" }, …]
getHolidayName('2026-09-22');         // '国民の休日' (a day sandwiched between two holidays)
```

A rendered calendar is in [`examples/vanilla-calendar/`](./examples/vanilla-calendar/).

## Drop-in element (`<eigyo-hours>`)

For sites without a build step, such as a WordPress "Custom HTML" block, paste this and you get an "open now" label, the next opening time, an hours table and the closing days:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/eigyo@0.2.0/src/element.js"></script>

<!-- use the hours text the shop already has -->
<eigyo-hours locale="en" text="平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休"></eigyo-hours>

<!-- or a JSON config; with "jsonld", structured data is added to <head> as well -->
<eigyo-hours show="status next" locale="en">
  <script type="application/json">
    { "weekly": { "mon": "10:00-18:00", "tue": "10:00-18:00" }, "closedDays": ["wed"],
      "jsonld": { "type": "Store", "name": "Sample Store", "address": "Iruma, Saitama, Japan" } }
  </script>
</eigyo-hours>
```

- `show` picks the parts: `status`, `next`, `table`, `closed` (all by default).
- No Shadow DOM, so your site's CSS applies: `.eigyo-status[data-open="true"]`, `.eigyo-next`, `.eigyo-table`, `.eigyo-closed`.
- The label refreshes every minute. Guesses made while reading the text are logged to the browser console.
- Some search engines do not read JSON-LD added by JavaScript. To be safe, paste the `<script>` from `npx eigyo jsonld` into your `<head>` directly.

With npm, `import 'eigyo/element';` registers the element.

## CLI (`npx eigyo`)

```sh
npx eigyo parse "平日 9:00〜18:00 土日祝休み"     # hours text → config JSON (exit code 2 if some text was not read)
npx eigyo check shop.json                        # print the hours table and closing days to review a config
npx eigyo status shop.json --at 2026-12-24T13:00+09:00 --locale en
npx eigyo jsonld shop.json --script              # <script type="application/ld+json"> for your <head>
npx eigyo calendar shop.json 2026-12 --locale en # month calendar, closed days marked with x
npx eigyo holidays 2027 --locale en
```

The config file is the object you would pass to `defineBusiness()`, as JSON (or a `.js` / `.mjs` file with `export default`). Put `toJsonLd()` options under a `"jsonld"` key:

```json
{
  "name": "Sample Cafe",
  "weekly": { "mon": "10:00-18:00", "tue": "10:00-18:00", "thu": "10:00-18:00" },
  "closedDays": ["wed"],
  "jsonld": { "type": "CafeOrCoffeeShop", "url": "https://example.com", "address": "Iruma, Saitama, Japan" }
}
```

## Framework examples

- [Astro](./examples/astro/)
- [Next.js (App Router)](./examples/nextjs/)
- [WordPress](./examples/wordpress/)
- [Business calendar in plain HTML](./examples/vanilla-calendar/)

## Configuration

| Key | Example | Meaning |
| --- | --- | --- |
| `weekly` | `{ mon: '10:00-18:00', fri: ['11:00-14:00', '17:00-26:00'] }` | Hours per weekday. `-`, `〜` and `～` all work as separators. Past midnight: `26:00` or `翌2:00` |
| `closedDays` | `['wed', '3rd-tue', 'last-mon', 'day-15', 'day-last']` | Regular closing days. `1st`–`5th` and `last` for the nth weekday of the month; `day-15` for the 15th of every month, `day-last` for the last day |
| `onHoliday` | `'weekly'` (default) / `'closed'` / `'sunday'` / `'saturday'` / `'10:00-15:00'` | Hours on public holidays. With `'sunday'`, a holiday is closed if Sunday is a weekly closing day |
| `closedDayOnHoliday` | `'closed'` (default) / `'open'` / `'next-day'` | When a regular closing day falls on a public holiday. `'next-day'` opens on the holiday and closes the first day after the holiday(s) instead (no shift if that day is already closed). Cannot be combined with `onHoliday: 'closed'` |
| `special` | `{ date, hours?, closed?, note?, noteEn? }` or `{ from, to, … }` | Temporary closures and special hours. **Without `hours` the day is closed.** Later entries win |
| `seasons` | `{ from: '07-15', to: '08-31', weekly?, closedDays?, name?, nameEn? }` | Seasonal hours. `MM-DD` repeats every year, `YYYY-MM-DD` is one year only |
| `lastOrder` | `30` | Last order, in minutes before closing. `LO21:30` written in a period wins |
| `timeZone` | `'Asia/Tokyo'` (default) | Time zones with daylight saving time are not supported |

Write regular closing days in `closedDays`. A weekday missing from `weekly` is closed too, but it is not shifted by `closedDayOnHoliday: 'next-day'`.

When `closedDayOnHoliday` is `'open'` or `'next-day'`, **also give the closing weekday hours in `weekly`**: those are the hours used when the holiday is open (tables still show the day as closed). Without them that holiday stays closed, and `defineBusiness` warns.

### How a day's hours are decided

The first matching rule wins.

| Order | Condition | Result (`reason`) |
| --- | --- | --- |
| 1 | The day is in `special` | That entry (`special`) |
| – | (Below, if a season covers the day, its `weekly` / `closedDays` are used) | |
| 2 | A regular closing day that is not a holiday, or `closedDayOnHoliday: 'closed'` | Closed (`closedDay`) |
| 3 | `next-day`, and this is the first day after a closing day that fell on a holiday (not if that holiday has a `special` entry) | Closed (`closedDayShifted`) |
| 4 | A public holiday and `onHoliday` is not `'weekly'` | `onHoliday` (`holiday`) |
| 5 | Otherwise | Weekly hours (`weekly` / `weeklyClosed`) |

Times are shown as `翌2:00` / `2:00` by default; use `timeStyle: 'extended'` for `26:00`.

## API

| Function | Description |
| --- | --- |
| `defineBusiness(config)` | Create a business. Config mistakes throw here, with a message saying what to fix |
| `getStatus(biz, at?)` | Current status (`open`, `current`, `next`, …). `at` is a `Date` or epoch milliseconds |
| `describeStatus(biz, at?, { timeStyle?, locale? })` | Display labels `{ label, nextLabel, status }` |
| `getDaySchedule(biz, 'YYYY-MM-DD')` | The schedule of one day and why (`reason`) |
| `getMonthSchedule(biz, year, month)` / `getSchedules(biz, from, days)` | Schedules for a month / n days |
| `weeklyTable(biz, { startOn?, closedLabel?, timeStyle?, locale?, date?, lastOrder? })` | Hours table by weekday |
| `formatClosedDays(biz, { locale?, date? })` | Closing days as a sentence |
| `formatPeriods(periods, { separator?, timeStyle?, dash?, locale?, lastOrder? })` | `"10:00〜14:00 / 17:00〜翌2:00"` |
| `calendarWeeks(biz, year, month, { startOn? })` | Month calendar as rows of 7 days |
| `parseHoursText(text)` | Hours text → `{ config, warnings, unparsed }` |
| `toJsonLd(biz, options)` / `toJsonLdScript(biz, options)` | Structured data (object / `<script>` tag) |
| `getHolidays(year, { locale? })` / `getHolidayName(date, { locale? })` / `isHoliday(date)` | Public holidays (`locale: 'en'` for English names) |
| `SUPPORTED_YEARS` / `CONFIRMED_THROUGH` | Supported holiday years / last year officially announced |
| `parsePeriod(input)` / `parsePeriods(input)` / `formatMinutes(min, style?)` / `formatDateJa(date)` | Time and date helpers |

## About the holidays

Holidays are computed from the Act on National Holidays (国民の祝日に関する法律). Tests check that 2020–2027 match the list published by the Cabinet Office.

- Equinox days are predictions from the standard formula until they are announced in the official gazette each February for the following year. The last announced year is `CONFIRMED_THROUGH` (currently 2027).
- The supported range is 2020–2099. `getHolidays` / `getHolidayName` throw a `RangeError` outside it; status functions treat those dates as having no holidays and warn once.
- Substitute holidays are named `'振替休日'` and sandwiched holidays `'国民の休日'` (the Cabinet Office lists both as `'休日'`).
- If the law changes, this library needs an update. Please open an issue.

## Contributing

Issues and pull requests are welcome, in English or Japanese. See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT

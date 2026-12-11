# eigyo

Business hours for Japanese shop and company websites.

- **Japanese public holidays** computed automatically (substitute holidays, sandwiched "national holidays", equinox days; 2020–2099)
- **Closing-day rules common in Japan**: every Wednesday, 3rd Tuesday, last Monday, closed on holidays, and *"if the regular closing day is a holiday, open that day and close the next day instead"*
- **Day-of-month closures**: "closed on the 15th", "closed on the last day of the month"
- **Late-night hours** such as `17:00-26:00` or `17:00-翌2:00`, and **last orders** (`'17:00-22:00 LO21:30'` or `lastOrder: 30`)
- **Seasonal hours**: summer hours, extra closing days in winter, one-off periods
- **New Year closures, temporary closures and short hours**
- Ready-to-display Japanese labels: "営業中（18:00まで）" (open until 18:00), "準備中（17:00から）" (opens at 17:00), next opening time
- **schema.org JSON-LD** for search engines. Holidays and special days are added with `validFrom` / `validThrough`, as in Google's guidelines (or in `specialOpeningHoursSpecification` with the `specialHoursProperty` option)
- **English labels** for visitors from abroad: `describeStatus(shop, now, { locale: 'en' })` → "Open until 18:00 · last order 17:30", English holiday names
- **Reads the hours text shops already have**: `parseHoursText('平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休')` returns a config, plus warnings and the parts it could not read
- **Drop-in `<eigyo-hours>` element** for sites without a build step (WordPress "Custom HTML" blocks etc.), and a **CLI** (`npx eigyo parse | check | status | jsonld | calendar | holidays`)

Zero dependencies. ES modules only (use `import`). Works in Node.js 20+ and browsers. Status is evaluated in the business's `timeZone` (default `Asia/Tokyo`), regardless of the server or browser time zone. Pass times as a `Date` or epoch milliseconds; strings are rejected because their meaning depends on the runtime.

```sh
npm install eigyo
```

```js
import { defineBusiness, describeStatus, toJsonLdScript } from 'eigyo';

const shop = defineBusiness({
  name: 'Sample Cafe',
  weekly: { mon: '10:00-18:00', tue: '10:00-18:00', thu: '10:00-18:00', fri: '10:00-22:00', sat: '9:00-18:00', sun: '9:00-17:00' },
  closedDays: ['wed', '3rd-tue'],
  closedDayOnHoliday: 'next-day',
  onHoliday: 'sunday', // on holidays, open the same hours as Sunday
  special: [{ from: '2026-12-29', to: '2027-01-03', closed: true, note: 'New Year holidays' }],
});

describeStatus(shop).label; // "営業中（18:00まで）"
toJsonLdScript(shop, { type: 'CafeOrCoffeeShop', url: 'https://example.com', address: 'Tokyo, Japan' });
```

Drop-in element, no build step:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/eigyo@0.2.0/src/element.js"></script>
<eigyo-hours locale="en" text="平日 10:00〜19:00 / 土日祝 10:00〜18:00 / 水曜定休"></eigyo-hours>
```

CLI:

```sh
npx eigyo parse "平日 9:00〜18:00 土日祝休み"   # hours text → config JSON
npx eigyo jsonld shop.json --script            # <script type="application/ld+json"> for your <head>
npx eigyo calendar shop.json 2026-12 --locale en
```

Examples for [Astro](./examples/astro/), [Next.js](./examples/nextjs/), [WordPress](./examples/wordpress/) and a [plain HTML business calendar](./examples/vanilla-calendar/) are in `examples/`.

See the [Japanese README](./README.md) for the full configuration reference. Holiday dates follow the Act on National Holidays; equinox days are predictions until officially announced each February for the following year (confirmed through `CONFIRMED_THROUGH`, currently 2027). Outside 2020–2099, `getHolidays` throws, while status functions treat dates as having no holidays.

License: MIT

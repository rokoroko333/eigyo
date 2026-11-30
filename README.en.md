# eigyo

Business hours for Japanese shop and company websites.

- **Japanese public holidays** computed automatically (substitute holidays, sandwiched "national holidays", equinox days; 2020–2099)
- **Closing-day rules common in Japan**: every Wednesday, 3rd Tuesday, last Monday, closed on holidays, and *"if the regular closing day is a holiday, open that day and close the next day instead"*
- **Late-night hours** such as `17:00-26:00` or `17:00-翌2:00`
- **New Year closures, temporary closures and short hours**
- Ready-to-display Japanese labels: "営業中（18:00まで）" (open until 18:00), "準備中（17:00から）" (opens at 17:00), next opening time
- **schema.org JSON-LD** for search engines. Holidays and special days are added with `validFrom` / `validThrough`, as in Google's guidelines (or in `specialOpeningHoursSpecification` with the `specialHoursProperty` option)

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

See the [Japanese README](./README.md) for the full configuration reference. Holiday dates follow the Act on National Holidays; equinox days are predictions until officially announced each February for the following year (confirmed through `CONFIRMED_THROUGH`, currently 2027). Outside 2020–2099, `getHolidays` throws, while status functions treat dates as having no holidays.

License: MIT

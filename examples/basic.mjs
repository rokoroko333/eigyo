import {
  defineBusiness, describeStatus, weeklyTable, formatClosedDays, toJsonLdScript, getMonthSchedule,
} from '../src/index.js';

const cafe = defineBusiness({
  name: 'サンプルカフェ',
  weekly: {
    mon: '10:00-18:00',
    tue: '10:00-18:00',
    thu: '10:00-18:00',
    fri: ['10:00-15:00', '17:00-22:00'],
    sat: '9:00-18:00',
    sun: '9:00-17:00',
  },
  closedDays: ['wed', '3rd-tue'],
  closedDayOnHoliday: 'next-day',
  onHoliday: 'sunday',
  special: [
    { from: '2026-12-29', to: '2027-01-03', note: '年末年始休業' },
    { date: '2026-12-24', hours: '10:00-15:00', note: '短縮営業' },
  ],
});

const { label, nextLabel } = describeStatus(cafe);
console.log('■ いまの営業状況');
console.log(label);
if (nextLabel) console.log(nextLabel);

console.log('\n■ 営業時間');
for (const row of weeklyTable(cafe)) console.log(`${row.label}  ${row.text}`);
console.log(`定休日：${formatClosedDays(cafe)}`);

console.log('\n■ 2026年12月の休業日');
console.log(getMonthSchedule(cafe, 2026, 12).filter((d) => !d.open).map((d) => d.date.slice(8)).join(' '));

console.log('\n■ <head> に入れる構造化データ');
console.log(toJsonLdScript(cafe, {
  type: 'CafeOrCoffeeShop',
  url: 'https://example.com',
  telephone: '04-0000-0000',
  address: { postalCode: '358-0000', region: '埼玉県', locality: '入間市', street: '豊岡1-1-1' },
  pretty: true,
}));

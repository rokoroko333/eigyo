// テーマのヘッダーに貼る構造化データ（JSON-LD）を作るスクリプト
//
// 使い方（このリポジトリを clone したフォルダで）:
//   node examples/wordpress/generate-jsonld.mjs > jsonld.html
// できた jsonld.html の中身をテーマの <head> に貼り付けます。
// 祝日・臨時休業などは今日から60日分しか入らないので、月に1回作り直して貼り替えてください。
//
// npm install eigyo したフォルダで使う場合は、下の import を 'eigyo' に変えてください。
import { defineBusiness, toJsonLdScript } from '../../src/index.js';

// custom-html-block.html と同じ内容にしてください
const shop = defineBusiness({
  name: 'サンプルカフェ',
  weekly: {
    mon: '10:00-18:00',
    tue: '10:00-18:00',
    wed: '10:00-18:00', // 水曜は定休日。祝日に当たった日は営業するので時間も書く
    thu: '10:00-18:00',
    fri: '10:00-20:00',
    sat: '9:00-18:00',
    sun: '9:00-17:00',
  },
  closedDays: ['wed'],
  closedDayOnHoliday: 'next-day',
  special: [
    { from: '2026-12-29', to: '2027-01-03', note: '年末年始休業' },
  ],
});

console.log(toJsonLdScript(shop, {
  type: 'CafeOrCoffeeShop',
  url: 'https://example.com',
  telephone: '04-0000-0000',
  address: { postalCode: '358-0000', region: '埼玉県', locality: '入間市', street: '豊岡1-1-1' },
  pretty: true,
}));

// 店舗の営業情報（ビルド時のコンポーネントとブラウザ用の <script> の両方から読み込みます）
import { defineBusiness } from 'eigyo';

export const shop = defineBusiness({
  name: 'サンプル食堂',
  weekly: {
    // 月曜は定休日ですが、祝日に当たった日は営業するので営業時間も書いておく
    mon: ['11:30-14:00', '17:00-23:00'],
    tue: ['11:30-14:00', '17:00-23:00'],
    wed: ['11:30-14:00', '17:00-23:00'],
    thu: ['11:30-14:00', '17:00-23:00'],
    fri: ['11:30-14:00', '17:00-翌2:00'], // 深夜営業（翌2:00まで）
    sat: '11:30-翌2:00',
    sun: '11:30-21:00',
  },
  closedDays: ['mon'],              // 月曜定休
  closedDayOnHoliday: 'next-day',   // 祝日の場合は営業して翌日休み
  special: [
    { from: '2026-12-31', to: '2027-01-03', note: '年末年始休業' },
    { date: '2026-12-30', hours: '11:30-15:00', note: '短縮営業' },
  ],
});

// 構造化データ（JSON-LD）に入れる店舗情報
export const jsonLdOptions = {
  type: 'Restaurant',
  url: 'https://example.com',
  telephone: '04-0000-0000',
  priceRange: '¥1,000〜¥3,000',
  address: { postalCode: '358-0000', region: '埼玉県', locality: '入間市', street: '豊岡1-1-1' },
};

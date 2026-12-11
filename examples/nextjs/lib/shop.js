// 店舗の営業情報（サーバーコンポーネントとクライアントコンポーネントの両方から import します）
import { defineBusiness } from 'eigyo';

export const shop = defineBusiness({
  name: 'サンプル工務店',
  weekly: {
    mon: '9:00-18:00',
    tue: '9:00-18:00',
    wed: '9:00-18:00',
    thu: '9:00-18:00',
    fri: '9:00-18:00',
    sat: '9:00-17:00',
    // 日曜は書かない → 休み
  },
  closedDays: ['2nd-sat', '4th-sat'], // 第2・第4土曜は定休日
  onHoliday: 'closed',                // 祝日は休み
  special: [
    { from: '2026-12-29', to: '2027-01-04', note: '年末年始休業' },
  ],
});

// 構造化データ（JSON-LD）に入れる店舗情報
export const jsonLdOptions = {
  type: 'HomeAndConstructionBusiness',
  url: 'https://example.com',
  telephone: '04-0000-0000',
  address: { postalCode: '358-0000', region: '埼玉県', locality: '入間市', street: '豊岡1-1-1' },
};

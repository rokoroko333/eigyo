import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineBusiness, toJsonLd, toJsonLdScript } from '../src/index.js';

const shop = defineBusiness({
  name: 'テスト電気',
  weekly: {
    mon: '09:00-18:00', tue: '09:00-18:00', wed: '09:00-18:00',
    thu: '09:00-18:00', fri: '09:00-18:00', sat: '09:00-12:00',
  },
  onHoliday: 'closed',
  special: [{ date: '2026-12-26', hours: '10:00-15:00' }],
});

test('毎週の営業時間を曜日でまとめる', () => {
  const ld = toJsonLd(shop, { from: '2026-12-01', days: 30 });
  assert.equal(ld['@type'], 'LocalBusiness');
  assert.deepEqual(ld.openingHoursSpecification, [
    { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '09:00', closes: '18:00' },
    { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Saturday'], opens: '09:00', closes: '12:00' },
  ]);
});

test('祝日・臨時営業を specialOpeningHoursSpecification に出す', () => {
  const ld = toJsonLd(shop, { from: '2026-11-01', days: 60 });
  const byDate = Object.fromEntries(ld.specialOpeningHoursSpecification.map((s) => [s.validFrom, s]));
  assert.equal(byDate['2026-11-03'].opens, '00:00'); // 文化の日は休業
  assert.equal(byDate['2026-11-03'].closes, '00:00');
  assert.equal(byDate['2026-12-26'].opens, '10:00');
  assert.equal(byDate['2026-12-26'].closes, '15:00');
  assert.equal(byDate['2026-12-01'], undefined); // 通常どおりの日は出さない
});

test('住所と追加項目', () => {
  const ld = toJsonLd(shop, {
    from: '2026-12-01', days: 1, type: 'Electrician',
    url: 'https://example.com', telephone: '04-0000-0000',
    address: { postalCode: '358-0000', region: '埼玉県', locality: '入間市', street: '豊岡1-1-1' },
    extra: { areaServed: '入間市' },
  });
  assert.equal(ld['@type'], 'Electrician');
  assert.deepEqual(ld.address, {
    '@type': 'PostalAddress', postalCode: '358-0000', addressRegion: '埼玉県',
    addressLocality: '入間市', streetAddress: '豊岡1-1-1', addressCountry: 'JP',
  });
  assert.equal(ld.areaServed, '入間市');
  assert.equal('specialOpeningHoursSpecification' in ld, false);
});

test('深夜営業は schema.org の書き方（閉店が開店より前）になる', () => {
  const bar = defineBusiness({ weekly: { fri: '18:00-26:00', sat: '18:00-24:00' } });
  const ld = toJsonLd(bar, { from: '2026-12-01', days: 1 });
  assert.equal(ld.openingHoursSpecification[0].closes, '02:00');
  assert.equal(ld.openingHoursSpecification[1].closes, '23:59');
});

test('script タグは HTML に安全に埋め込める', () => {
  const b = defineBusiness({ name: '</script><b>店' });
  const html = toJsonLdScript(b, { from: '2026-12-01', days: 1 });
  assert.ok(html.startsWith('<script type="application/ld+json">'));
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.ok(html.includes('\\u003c/script>'));
});

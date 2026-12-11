// 0.2 で追加した機能: ラストオーダー・季節営業・毎月◯日の定休日・英語表示・営業カレンダー
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defineBusiness, getDaySchedule, getStatus, describeStatus, formatClosedDays, weeklyTable, formatPeriods,
  calendarWeeks, toJsonLd, getHolidays, getHolidayName, parsePeriod, parseHoursText, getMonthSchedule,
} from '../src/index.js';

const jst = (s) => new Date(`${s}+09:00`);
const closedDates = (b, y, m) => getMonthSchedule(b, y, m).filter((d) => !d.open).map((d) => d.date.slice(8));

// ---- ラストオーダー ----------------------------------------------------

test('営業時間の後ろに LO を書ける', () => {
  assert.deepEqual(parsePeriod('17:00-22:00 LO21:30'), { start: 1020, end: 1320, lastOrder: 1290 });
  assert.deepEqual(parsePeriod('17:00〜22:00 L.O. 21:30'), { start: 1020, end: 1320, lastOrder: 1290 });
  assert.deepEqual(parsePeriod('18:00-26:00 LO1:30'), { start: 1080, end: 1560, lastOrder: 1530 });
  assert.deepEqual(parsePeriod('18:00-26:00 LO翌1:30'), { start: 1080, end: 1560, lastOrder: 1530 });
  assert.deepEqual(parsePeriod({ start: '11:00', end: '14:00', lastOrder: '13:30' }), { start: 660, end: 840, lastOrder: 810 });
  assert.deepEqual(parsePeriod('10:00-18:00'), { start: 600, end: 1080 }); // LO がなければキーもない
});

test('LO が営業時間の外ならエラー', () => {
  assert.throws(() => parsePeriod('17:00-22:00 LO23:00'), /営業時間の中/);
  assert.throws(() => parsePeriod('17:00-22:00 LO16:00'), /営業時間の中/);
  assert.throws(() => parsePeriod('17:00-22:00 LO21:75'), /ラストオーダー/);
});

test('lastOrder（閉店の n 分前）は LO のない営業時間すべてに付く', () => {
  const b = defineBusiness({
    weekly: { mon: ['11:00-14:00', '17:00-22:00 LO21:00'] },
    onHoliday: '12:00-15:00',
    special: [{ date: '2026-12-24', hours: '17:00-23:00' }],
    lastOrder: 30,
  });
  assert.deepEqual(b.weekly.mon.map((p) => p.lastOrder), [810, 1260]);
  assert.equal(b.holidayPeriods[0].lastOrder, 870);
  assert.equal(getDaySchedule(b, '2026-12-24').periods[0].lastOrder, 1350);
  assert.throws(() => defineBusiness({ lastOrder: 0 }), /lastOrder/);
  assert.throws(() => defineBusiness({ lastOrder: 1.5 }), /lastOrder/);
  assert.throws(() => defineBusiness({ weekly: { mon: '10:00-10:20' }, lastOrder: 30 }), /lastOrder/);
});

test('営業中の表示にラストオーダーが入る', () => {
  const b = defineBusiness({ weekly: { tue: ['11:30-14:00 LO13:30', '17:00-26:00 LO25:00'] } });
  assert.equal(describeStatus(b, jst('2026-12-01T12:00:00')).label, '営業中（14:00まで・L.O. 13:30）');
  assert.equal(describeStatus(b, jst('2026-12-01T13:45:00')).label, '営業中（14:00まで・ラストオーダー終了）');
  // 前日からの深夜営業は今日の時刻で
  assert.equal(describeStatus(b, jst('2026-12-02T00:30:00')).label, '営業中（2:00まで・L.O. 1:00）');
  assert.equal(describeStatus(b, jst('2026-12-02T01:10:00')).label, '営業中（2:00まで・ラストオーダー終了）');
  assert.equal(getStatus(b, jst('2026-12-02T01:10:00')).current.lastOrderPassed, true);
  assert.equal(describeStatus(b, jst('2026-12-01T12:00:00'), { locale: 'en' }).label, 'Open until 14:00 · last order 13:30');
  assert.equal(describeStatus(b, jst('2026-12-01T13:45:00'), { locale: 'en' }).label, 'Open until 14:00 · last orders taken');
});

test('表にもラストオーダーが出る（lastOrder: false で隠せる）', () => {
  const b = defineBusiness({ weekly: { mon: '17:00-26:00 LO25:30' } });
  assert.equal(weeklyTable(b)[0].text, '17:00〜翌2:00（L.O. 翌1:30）');
  assert.equal(weeklyTable(b, { lastOrder: false })[0].text, '17:00〜翌2:00');
  assert.equal(weeklyTable(b, { locale: 'en' })[0].text, '17:00–2:00 (last order 1:30)');
  assert.equal(formatPeriods(b.weekly.mon, { timeStyle: 'extended' }), '17:00〜26:00（L.O. 25:30）');
});

// ---- 毎月◯日の定休日 ----------------------------------------------------

test('毎月15日・末日の定休日', () => {
  const b = defineBusiness({
    weekly: Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => [d, '10:00-18:00'])),
    closedDays: ['day-15', 'day-last'],
  });
  assert.deepEqual(closedDates(b, 2027, 2), ['15', '28']);
  assert.deepEqual(closedDates(b, 2028, 2), ['15', '29']); // うるう年
  assert.deepEqual(closedDates(b, 2027, 4), ['15', '30']);
  assert.equal(getDaySchedule(b, '2027-04-15').reason, 'closedDay');
  assert.equal(formatClosedDays(b), '毎月15日・末日');
  assert.equal(formatClosedDays(b, { locale: 'en' }), 'the 15th and last day of each month');
  assert.throws(() => defineBusiness({ closedDays: ['day-32'] }), /定休日の指定/);
  assert.throws(() => defineBusiness({ closedDays: ['day-0'] }), /定休日の指定/);
});

test('毎月31日は31日のない月には来ない', () => {
  const b = defineBusiness({ weekly: { mon: '9:00-17:00', tue: '9:00-17:00', wed: '9:00-17:00', thu: '9:00-17:00', fri: '9:00-17:00' }, closedDays: ['day-31'] });
  assert.equal(getMonthSchedule(b, 2027, 6).filter((d) => d.reason === 'closedDay').length, 0);
  assert.equal(getDaySchedule(b, '2027-03-31').reason, 'closedDay');
});

test('毎月◯日が祝日なら翌日に振り替えられる', () => {
  const all = Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => [d, '10:00-18:00']));
  const b = defineBusiness({ weekly: all, closedDays: ['day-3'], closedDayOnHoliday: 'next-day' });
  assert.equal(getDaySchedule(b, '2026-11-03').reason, 'weekly'); // 文化の日は営業
  assert.equal(getDaySchedule(b, '2026-11-04').reason, 'closedDayShifted');
});

// ---- 季節営業 ----------------------------------------------------------

const seaside = defineBusiness({
  name: '海辺の食堂',
  weekly: { mon: '11:00-15:00', tue: '11:00-15:00', thu: '11:00-15:00', fri: '11:00-15:00', sat: '11:00-17:00', sun: '11:00-17:00' },
  closedDays: ['wed'],
  onHoliday: 'sunday',
  seasons: [
    { from: '07-15', to: '08-31', name: '夏季営業', nameEn: 'Summer hours', weekly: { mon: '10:00-20:00', tue: '10:00-20:00', wed: '10:00-20:00', thu: '10:00-20:00', fri: '10:00-20:00', sat: '9:00-20:00', sun: '9:00-20:00' }, closedDays: [] },
    { from: '12-20', to: '02-10', name: '冬季営業', closedDays: ['tue', 'wed'] },
    { from: '2027-08-10', to: '2027-08-12', name: '工事のため短縮', weekly: { tue: '11:00-13:00', wed: '11:00-13:00', thu: '11:00-13:00' } },
  ],
});

test('季節ごとに毎週の営業時間と定休日が変わる', () => {
  // 通常: 水曜定休
  assert.equal(getDaySchedule(seaside, '2027-06-02').reason, 'closedDay');
  // 夏: 水曜も営業、時間が長い
  const summer = getDaySchedule(seaside, '2027-07-21');
  assert.equal(summer.reason, 'weekly');
  assert.deepEqual(summer.periods, [{ start: 600, end: 1200 }]);
  assert.deepEqual(summer.season, { index: 0, name: '夏季営業', nameEn: 'Summer hours' });
  assert.equal(getDaySchedule(seaside, '2027-06-02').season, null);
  // 夏の祝日（海の日）は夏の日曜の時間
  assert.deepEqual(getDaySchedule(seaside, '2027-07-19').periods, [{ start: 540, end: 1200 }]);
});

test('年をまたぐ季節と、その年だけの季節（後に書いたほうが優先）', () => {
  assert.equal(getDaySchedule(seaside, '2026-12-22').reason, 'closedDay'); // 冬は火曜も定休
  assert.equal(getDaySchedule(seaside, '2027-02-09').reason, 'closedDay');
  assert.equal(getDaySchedule(seaside, '2027-02-16').reason, 'weekly'); // 冬が明けた火曜
  assert.deepEqual(getDaySchedule(seaside, '2027-08-10').periods, [{ start: 660, end: 780 }]);
  assert.equal(getDaySchedule(seaside, '2027-08-13').season.name, '夏季営業');
  assert.deepEqual(getDaySchedule(seaside, '2028-08-10').periods, [{ start: 600, end: 1200 }]); // 2028年は夏の時間
});

test('季節の表と定休日の説明（date で切り替え）', () => {
  assert.equal(weeklyTable(seaside)[2].text, '定休日');
  assert.equal(weeklyTable(seaside, { date: '2027-08-01' })[2].text, '10:00〜20:00');
  assert.equal(formatClosedDays(seaside), '水曜日');
  assert.equal(formatClosedDays(seaside, { date: '2027-01-10' }), '火曜日、水曜日');
  assert.equal(formatClosedDays(seaside, { date: '2027-08-01' }), 'なし');
});

test('季節の設定ミスはエラー', () => {
  assert.throws(() => defineBusiness({ seasons: [{ from: '07-01' }] }), /from と to/);
  assert.throws(() => defineBusiness({ seasons: [{ from: '07-01', to: '2027-08-31' }] }), /同じ形式/);
  assert.throws(() => defineBusiness({ seasons: [{ from: '2027-08-31', to: '2027-07-01' }] }), /逆/);
  assert.throws(() => defineBusiness({ seasons: [{ from: '13-01', to: '13-02' }] }), /日付|存在しない/);
  assert.throws(() => defineBusiness({ seasons: [{ from: '7/1', to: '8/31' }] }), /MM-DD/);
  assert.doesNotThrow(() => defineBusiness({ seasons: [{ from: '02-29', to: '03-01' }] }));
});

test('JSON-LD: 季節営業中は、その季節の時間を毎週の営業時間として出す', () => {
  const ld = toJsonLd(seaside, { from: '2027-07-20', days: 30, address: '神奈川県', name: '海辺の食堂' });
  const weekly = ld.openingHoursSpecification.filter((s) => !s.validFrom);
  assert.deepEqual(weekly, [
    { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Sunday', 'Saturday'], opens: '09:00', closes: '20:00' },
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      opens: '10:00', closes: '20:00',
    },
  ]);
  // 季節が明けた 9/1 以降（と工事の短縮）は validFrom 付きで出る
  const special = ld.openingHoursSpecification.filter((s) => s.validFrom);
  assert.ok(special.some((s) => s.validFrom === '2027-08-10' && s.closes === '13:00'));
  assert.ok(special.every((s) => s.validFrom >= '2027-07-20'));
});

// ---- 英語表示 ----------------------------------------------------------

const cafe = defineBusiness({
  weekly: { mon: '10:00-18:00', tue: '10:00-18:00', thu: '10:00-18:00', fri: '10:00-18:00', sat: '9:00-18:00', sun: '9:00-17:00' },
  closedDays: ['wed', '2nd-tue', '4th-tue'],
  closedDayOnHoliday: 'next-day',
  onHoliday: 'sunday',
  special: [
    { from: '2026-12-29', to: '2027-01-03', note: '年末年始休業', noteEn: 'New Year holidays' },
    { date: '2026-12-24', hours: '10:00-15:00', note: '短縮営業', noteEn: 'short hours' },
  ],
});
const en = (at) => describeStatus(cafe, jst(at), { locale: 'en' });

test('英語の営業状況', () => {
  assert.equal(en('2026-12-07T12:00:00').label, 'Open until 18:00');
  assert.equal(en('2026-12-07T08:00:00').label, 'Opens at 10:00');
  assert.equal(en('2026-12-07T19:00:00').label, 'Closed for today');
  assert.equal(en('2026-12-02T12:00:00').label, 'Closed today (regular day off)');
  assert.equal(en('2026-12-02T12:00:00').nextLabel, 'Next open: Thu, Dec 3, 10:00');
  assert.equal(en('2026-12-30T12:00:00').label, 'Closed today (New Year holidays)');
  assert.equal(en('2026-12-24T12:00:00').label, 'Open until 15:00 · short hours');
  // 定休日の水曜が祝日（2026-09-23 秋分の日）→ 翌日休み
  assert.equal(en('2026-09-24T12:00:00').label, 'Closed today (regular day off, moved from a public holiday)');
});

test('英語の祝日休みは祝日名を出す', () => {
  const b = defineBusiness({ weekly: { tue: '9:00-17:00', wed: '9:00-17:00' }, onHoliday: 'closed' });
  assert.equal(describeStatus(b, jst('2026-11-03T12:00:00'), { locale: 'en' }).label, 'Closed today (Culture Day)');
  assert.equal(describeStatus(b, jst('2026-11-03T12:00:00')).label, '本日は祝日のため休業です');
});

test('英語の表と定休日', () => {
  const t = weeklyTable(cafe, { locale: 'en' });
  assert.deepEqual(t.map((r) => r.label), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.equal(t[1].note, 'Closed on the 2nd and 4th Tuesday');
  assert.equal(t[2].text, 'Closed');
  assert.equal(weeklyTable(cafe)[1].note, '第2・第4火曜日は定休日');
  assert.equal(formatClosedDays(cafe), '水曜日、第2・第4火曜日（祝日の場合は翌日）');
  assert.equal(
    formatClosedDays(cafe, { locale: 'en' }),
    'Wednesdays, the 2nd and 4th Tuesday (moved to the next day if a public holiday)',
  );
  assert.throws(() => describeStatus(cafe, jst('2026-12-07T12:00:00'), { locale: 'fr' }), /locale/);
});

test('祝日の英語名', () => {
  const h = getHolidays(2026, { locale: 'en' });
  assert.equal(h.length, getHolidays(2026).length);
  assert.deepEqual(h[0], { date: '2026-01-01', name: "New Year's Day" });
  assert.equal(getHolidayName('2026-05-06', { locale: 'en' }), 'Substitute Holiday');
  assert.equal(getHolidayName('2026-09-22', { locale: 'en' }), "Citizens' Holiday");
  assert.equal(getHolidayName('2026-12-01', { locale: 'en' }), null);
  assert.ok(h.every((x) => /^[\x20-\x7e]+$/.test(x.name)));
});

// ---- 営業カレンダー ----------------------------------------------------

test('calendarWeeks は週ごとの7列の行を返す', () => {
  const weeks = calendarWeeks(cafe, 2026, 12);
  assert.ok(weeks.every((w) => w.length === 7));
  assert.equal(weeks[0][0], null); // 2026-12-01 は火曜。日曜始まりなので先頭2つは空
  assert.equal(weeks[0][1], null);
  assert.equal(weeks[0][2].date, '2026-12-01');
  assert.equal(weeks[0][2].day, 1);
  assert.equal(weeks.flat().filter(Boolean).length, 31);
  const monFirst = calendarWeeks(cafe, 2026, 12, { startOn: 'mon' });
  assert.equal(monFirst[0][1].date, '2026-12-01');
  assert.equal(monFirst.at(-1).filter(Boolean).at(-1).date, '2026-12-31');
  assert.throws(() => calendarWeeks(cafe, 2026, 13), /年月/);
});

// ---- JSON-LD の追加項目 --------------------------------------------------

test('JSON-LD に @id・description・email・logo・sameAs を出せる', () => {
  const ld = toJsonLd(cafe, {
    from: '2026-12-01', days: 1, name: 'サンプルカフェ', address: '埼玉県入間市',
    id: 'https://example.com/#shop', description: '駅前の小さなカフェ', email: 'info@example.com',
    logo: 'https://example.com/logo.png', sameAs: ['https://www.instagram.com/example'],
  });
  assert.equal(ld['@id'], 'https://example.com/#shop');
  assert.equal(ld.description, '駅前の小さなカフェ');
  assert.equal(ld.email, 'info@example.com');
  assert.equal(ld.logo, 'https://example.com/logo.png');
  assert.deepEqual(ld.sameAs, ['https://www.instagram.com/example']);
  assert.equal(JSON.stringify(ld).includes('lastOrder'), false);
});

// ---- 設定の落とし穴の警告 --------------------------------------------------

test('定休日が祝日で営業する設定なのに、その曜日の時間がないと警告する', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  defineBusiness({ weekly: { tue: '10:00-18:00' }, closedDays: ['mon'], closedDayOnHoliday: 'next-day' });
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /mon の営業時間がない/);
  defineBusiness({ weekly: { mon: '10:00-18:00' }, closedDays: ['mon'], closedDayOnHoliday: 'next-day' });
  defineBusiness({ weekly: { sun: '10:00-18:00' }, closedDays: ['mon'], closedDayOnHoliday: 'next-day', onHoliday: 'sunday' });
  assert.equal(warn.mock.callCount(), 1);
});

// ---- テキストから設定まで ------------------------------------------------

test('営業時間の文章 → 設定 → 営業中表示・JSON-LD', () => {
  const { config, unparsed } = parseHoursText(
    '営業時間 11:30〜14:00（L.O.13:30）／17:00〜23:00（L.O.22:30） 定休日：月曜日（祝日の場合は翌日）、毎月末日',
  );
  assert.deepEqual(unparsed, []);
  const shop = defineBusiness({ name: '食堂', ...config });
  assert.equal(describeStatus(shop, jst('2026-12-01T12:00:00')).label, '営業中（14:00まで・L.O. 13:30）');
  assert.equal(getDaySchedule(shop, '2026-12-31').reason, 'closedDay');
  assert.equal(formatClosedDays(shop), '月曜日、毎月末日（祝日の場合は翌日）');
  const ld = toJsonLd(shop, { from: '2026-12-01', days: 31, address: '埼玉県入間市' });
  assert.ok(ld.openingHoursSpecification.some((s) => s.validFrom === '2026-12-31' && s.opens === '00:00'));
});

// ---- 見直しで見つかったケース ----------------------------------------------

test('季節の weekly は書いた曜日だけ置き換わる（休みにするときは null）', () => {
  const b = defineBusiness({
    weekly: { mon: '10:00-18:00', tue: '10:00-18:00', wed: '10:00-18:00' },
    seasons: [{ from: '2027-08-09', to: '2027-08-15', weekly: { tue: '11:00-13:00', wed: null } }],
  });
  assert.deepEqual(getDaySchedule(b, '2027-08-09').periods, [{ start: 600, end: 1080 }]); // 月は通常
  assert.deepEqual(getDaySchedule(b, '2027-08-10').periods, [{ start: 660, end: 780 }]);
  assert.equal(getDaySchedule(b, '2027-08-11').reason, 'weeklyClosed');
});

test('季節を "〜02-28" と書くと、うるう年の 2/29 も含む', () => {
  const b = defineBusiness({
    weekly: { tue: '10:00-18:00' },
    seasons: [{ from: '11-01', to: '02-28', weekly: { tue: '10:00-16:00' } }, { from: '03-10', to: '03-20', weekly: { tue: null } }],
  });
  assert.deepEqual(getDaySchedule(b, '2028-02-29').periods, [{ start: 600, end: 960 }]);
  assert.equal(getDaySchedule(b, '2028-02-29').season.index, 0);
  assert.equal(getDaySchedule(b, '2028-03-01').season, null);
});

test('LO はいろいろな書き方を受け付ける（全角・空白なし・L.O）', () => {
  const lo = { start: 1020, end: 1320, lastOrder: 1290 };
  assert.deepEqual(parsePeriod('17:00-22:00LO21:30'), lo);
  assert.deepEqual(parsePeriod('１７：００〜２２：００ ＬＯ２１：３０'), lo);
  assert.deepEqual(parsePeriod('17:00-22:00 L.O 21:30'), lo);
  assert.deepEqual(parsePeriod('17:00-22:00 lo 21:30'), lo);
  const t0 = performance.now();
  assert.throws(() => parsePeriod(`${' '.repeat(50_000)}x`));
  assert.ok(performance.now() - t0 < 100);
});

test('文章の「第6火曜」は毎週火曜と取り違えない', () => {
  const r = parseHoursText('10:00〜18:00 第6火曜定休');
  assert.equal(r.config.closedDays, undefined);
  assert.deepEqual(r.unparsed, ['第6火曜']);
  assert.deepEqual(parseHoursText('10:00〜18:00 第2・6水曜休み').config.closedDays, ['2nd-wed']);
});

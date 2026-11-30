// 公開前レビューで見つかった境界・組み合わせのケース
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  defineBusiness, getDaySchedule, getStatus, getMonthSchedule, describeStatus, getHolidays,
  getHolidayName, weeklyTable, formatClosedDays, parsePeriod, CONFIRMED_THROUGH,
} from '../src/index.js';

const jst = (s) => new Date(`${s}+09:00`);
const reasons = (b, dates) => dates.map((d) => getDaySchedule(b, d).reason);

test('2020〜2027年の祝日が内閣府の発表と一致する', () => {
  const expected = JSON.parse(readFileSync(new URL('./fixtures/cao-holidays-2020-2027.json', import.meta.url)));
  for (const [year, dates] of Object.entries(expected)) {
    assert.deepEqual(getHolidays(+year).map((h) => h.date), dates, `${year}年`);
  }
  assert.equal(CONFIRMED_THROUGH, 2027);
});

test('2020・2021年は通常の海の日・山の日・スポーツの日がない', () => {
  assert.equal(getHolidayName('2020-07-20'), null);
  assert.equal(getHolidayName('2020-08-11'), null);
  assert.equal(getHolidayName('2020-10-12'), null);
  assert.equal(getHolidayName('2020-07-23'), '海の日');
  assert.equal(getHolidayName('2021-07-22'), '海の日');
  assert.equal(getHolidayName('2021-07-19'), null);
});

test('対応範囲の端でも営業判定は落ちない', (t) => {
  t.mock.method(console, 'warn', () => {});
  const b = defineBusiness({ weekly: { wed: '10:00-18:00', thu: '10:00-18:00' } });
  assert.equal(getStatus(b, jst('2020-01-01T00:30:00')).open, false);
  assert.equal(getStatus(b, jst('2020-01-02T12:00:00')).open, true);
  assert.equal(getMonthSchedule(b, 2019, 12).length, 31);
  assert.ok(getStatus(b, jst('2099-12-31T12:00:00')).next);
});

test('getStatus は Date とエポックミリ秒だけ受け付ける（文字列は実行環境で解釈が変わるため不可）', () => {
  const b = defineBusiness({ weekly: { tue: '10:00-18:00' } });
  assert.deepEqual(getStatus(b, new Date('2026-12-01T10:30:00+09:00')).now, { date: '2026-12-01', minutes: 630 });
  assert.deepEqual(getStatus(b, Date.UTC(2026, 11, 1, 1, 30)).now, { date: '2026-12-01', minutes: 630 });
  assert.throws(() => getStatus(b, '2026-12-01T10:30'), /文字列は不可/);
  assert.throws(() => describeStatus(b, '2026-12-01T10:30:00+09:00'), TypeError);
  assert.throws(() => getStatus(b, new Date('invalid')), TypeError);
});

test('special は定休日より優先し、後に書いたものが優先', () => {
  const b = defineBusiness({
    weekly: { mon: '10:00-18:00', tue: '10:00-18:00', wed: '10:00-18:00' },
    closedDays: ['wed'],
    special: [
      { date: '2026-12-02', hours: '12:00-16:00', note: '臨時営業' },
      { from: '2026-12-07', to: '2026-12-09', closed: true },
      { date: '2026-12-08', hours: '10:00-12:00' },
    ],
  });
  assert.deepEqual(getDaySchedule(b, '2026-12-02').periods, [{ start: 720, end: 960 }]);
  assert.deepEqual(reasons(b, ['2026-12-07', '2026-12-08', '2026-12-09']), ['special', 'special', 'special']);
  assert.equal(getDaySchedule(b, '2026-12-08').open, true);
  assert.equal(getDaySchedule(b, '2026-12-09').open, false);
});

test('祝日の定休日を臨時休業にしたら、翌日に振り替えない', () => {
  const b = defineBusiness({
    weekly: { mon: '10:00-18:00', tue: '10:00-18:00' },
    closedDays: ['mon'], closedDayOnHoliday: 'next-day',
    special: [{ date: '2026-01-12', closed: true, note: '臨時休業' }],
  });
  assert.deepEqual(reasons(b, ['2026-01-12', '2026-01-13']), ['special', 'weekly']);
});

test('振替定休は「翌日」。翌日がもともと定休日なら振替はしない', () => {
  const b = defineBusiness({
    weekly: { mon: '9:00-17:00', tue: '9:00-17:00', wed: '9:00-17:00' }, closedDays: ['mon', 'tue'], closedDayOnHoliday: 'next-day',
  });
  // 2026-01-12（月・成人の日）。翌日の火曜はもともと定休日
  assert.deepEqual(reasons(b, ['2026-01-12', '2026-01-13', '2026-01-14']), ['weekly', 'closedDay', 'weekly']);
});

test('金曜定休が祝日なら、翌日の土曜が振替（土曜が営業日のとき）', () => {
  const b = defineBusiness({
    weekly: { fri: '9:00-17:00', sat: '9:00-17:00' }, closedDays: ['fri'], closedDayOnHoliday: 'next-day',
  });
  // 2028-11-03（金・文化の日）→ 11/4（土）が休み
  assert.deepEqual(reasons(b, ['2028-11-03', '2028-11-04', '2028-11-11']), ['weekly', 'closedDayShifted', 'weekly']);
});

test('祝日休みと振替定休は同時に指定できない', () => {
  assert.throws(() => defineBusiness({ onHoliday: 'closed', closedDayOnHoliday: 'next-day' }), /同時に指定できません/);
});

test('onHoliday のほかの指定', () => {
  const sat = defineBusiness({ weekly: { mon: '10:00-18:00', sat: '11:00-15:00' }, onHoliday: 'saturday' });
  assert.deepEqual(getDaySchedule(sat, '2026-01-12').periods, [{ start: 660, end: 900 }]);
  const custom = defineBusiness({ weekly: { mon: '10:00-18:00' }, onHoliday: '10:00-15:00' });
  assert.deepEqual(getDaySchedule(custom, '2026-01-12').periods, [{ start: 600, end: 900 }]);
  const obj = defineBusiness({ weekly: { mon: '10:00-18:00' }, onHoliday: { hours: ['10:00-12:00', '13:00-15:00'] } });
  assert.equal(getDaySchedule(obj, '2026-01-12').periods.length, 2);
  const open = defineBusiness({ weekly: { mon: '10:00-18:00' }, closedDays: ['mon'], closedDayOnHoliday: 'open' });
  assert.equal(getDaySchedule(open, '2026-01-12').open, true);
  assert.equal(getDaySchedule(open, '2026-01-19').open, false);
  // 日曜が毎週の定休日なら「祝日は日曜と同じ」でも休み
  const sunClosed = defineBusiness({ weekly: { mon: '10:00-18:00', sun: '10:00-18:00' }, closedDays: ['sun'], onHoliday: 'sunday' });
  assert.equal(getDaySchedule(sunClosed, '2026-01-12').open, false);
  assert.throws(() => defineBusiness({ onHoliday: false }), /onHoliday/);
  assert.throws(() => defineBusiness({ onHoliday: { hours: null } }), /onHoliday/);
});

test('第5・最終の曜日', () => {
  const b = defineBusiness({ weekly: { sat: '10:00-18:00', mon: '10:00-18:00' }, closedDays: ['5th-sat', 'last-mon'] });
  assert.equal(getDaySchedule(b, '2026-12-26').open, true); // 2026年12月の土曜は4回
  assert.equal(getDaySchedule(b, '2027-01-30').open, false); // 2027年1月の第5土曜
  assert.equal(getDaySchedule(b, '2026-11-30').open, false); // 11月の最終月曜（30日）
  assert.equal(getDaySchedule(b, '2026-11-23').open, true);
});

test('深夜営業の境目と、翌日が臨時休業のとき', () => {
  const bar = defineBusiness({
    weekly: { mon: '10:00-24:00', thu: '18:00-26:00', fri: '18:00-26:00' },
    special: [{ date: '2026-12-04', closed: true, note: '臨時休業' }],
  });
  assert.equal(getStatus(bar, jst('2026-12-08T00:00:00')).open, false); // 月曜 24:00 で閉店
  // 金曜が臨時休業でも、木曜の深夜営業（〜2:00）は続く
  assert.equal(describeStatus(bar, jst('2026-12-04T01:00:00')).label, '営業中（2:00まで）');
  assert.equal(describeStatus(bar, jst('2026-12-04T03:00:00')).label, '本日は休業（臨時休業）です');
});

test('次の営業日が見つからないときは nextLabel が null', () => {
  const b = defineBusiness({ weekly: { mon: '10:00-18:00' }, special: [{ from: '2026-12-01', to: '2027-03-31', closed: true }] });
  const r = describeStatus(b, jst('2026-12-07T12:00:00'));
  assert.equal(r.nextLabel, null);
  assert.equal(r.status.next, null);
});

test('短縮営業の注記と準備中', () => {
  const b = defineBusiness({ weekly: { thu: '10:00-18:00' }, special: [{ date: '2026-12-24', hours: '12:00-15:00', note: '短縮営業' }] });
  assert.equal(describeStatus(b, jst('2026-12-24T11:00:00')).label, '準備中（12:00から）　短縮営業');
  assert.equal(describeStatus(b, jst('2026-12-24T13:00:00')).label, '営業中（15:00まで）　短縮営業');
});

test('設定ミスを defineBusiness の時点で見つける', () => {
  assert.throws(() => defineBusiness({ timeZone: 'Asia/Tokio' }), /timeZone/);
  assert.throws(() => parsePeriod('18:00-翌19:00'), /長すぎ/);
  assert.throws(() => defineBusiness({ weekly: { fri: '18:00-30:00', sat: '05:00-10:00' } }), /重なって/);
  assert.throws(() => defineBusiness({ weekly: { sat: '18:00-26:00', sun: '01:00-10:00' } }), /重なって/);
  assert.deepEqual(parsePeriod({ start: '9:00', end: '17:00' }), { start: 540, end: 1020 });
});

test('営業時間の表に第n曜日の定休日を注記し、定休日の説明は月曜始まり', () => {
  const b = defineBusiness({
    weekly: { tue: '10:00-18:00', thu: '10:00-18:00', sun: '10:00-18:00' }, closedDays: ['3rd-tue'], closedDayOnHoliday: 'next-day',
  });
  const tue = weeklyTable(b)[1];
  assert.equal(tue.text, '10:00〜18:00');
  assert.equal(tue.note, '第3火曜日は定休日');
  assert.equal(weeklyTable(b)[0].note, null);
  assert.equal(formatClosedDays(b), '月曜日、水曜日、金曜日、土曜日、第3火曜日（祝日の場合は翌日）');
});

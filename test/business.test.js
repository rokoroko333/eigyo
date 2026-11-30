import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineBusiness, getDaySchedule, getStatus, getMonthSchedule, parsePeriod } from '../src/index.js';

const jst = (s) => new Date(`${s}+09:00`);

const cafe = defineBusiness({
  name: 'テストカフェ',
  weekly: {
    mon: '10:00-18:00', tue: '10:00-18:00', thu: '10:00-18:00',
    fri: '10:00-18:00', sat: '09:00-17:00', sun: '09:00-17:00',
  },
  closedDays: ['wed', '3rd-tue'],
  special: [
    { from: '2026-12-29', to: '2027-01-03', closed: true, note: '年末年始休業' },
    { date: '2026-12-24', hours: '10:00-15:00', note: '短縮営業' },
  ],
});

test('営業時間の書き方', () => {
  assert.deepEqual(parsePeriod('10:00-18:00'), { start: 600, end: 1080 });
  assert.deepEqual(parsePeriod('10:00〜18:00'), { start: 600, end: 1080 });
  assert.deepEqual(parsePeriod('18:00-26:00'), { start: 1080, end: 1560 });
  assert.deepEqual(parsePeriod('18:00～翌2:00'), { start: 1080, end: 1560 });
  assert.throws(() => parsePeriod('18:00-02:00'), RangeError);
  assert.throws(() => parsePeriod('10時から'), TypeError);
});

test('通常営業日・定休日・第n曜日', () => {
  assert.equal(getDaySchedule(cafe, '2026-12-01').reason, 'weekly');
  assert.equal(getDaySchedule(cafe, '2026-12-02').reason, 'closedDay');
  const thirdTue = getDaySchedule(cafe, '2026-12-15');
  assert.equal(thirdTue.open, false);
  assert.equal(thirdTue.reason, 'closedDay');
  assert.equal(getDaySchedule(cafe, '2026-12-22').open, true);
});

test('臨時休業と短縮営業', () => {
  const nye = getDaySchedule(cafe, '2026-12-31');
  assert.equal(nye.open, false);
  assert.equal(nye.note, '年末年始休業');
  const eve = getDaySchedule(cafe, '2026-12-24');
  assert.deepEqual(eve.periods, [{ start: 600, end: 900 }]);
  assert.equal(getDaySchedule(cafe, '2027-01-04').reason, 'weekly');
});

test('祝日の扱い: 祝日休み', () => {
  const b = defineBusiness({ weekly: { mon: '10:00-18:00' }, onHoliday: 'closed' });
  const d = getDaySchedule(b, '2026-01-12');
  assert.equal(d.holidayName, '成人の日');
  assert.equal(d.open, false);
  assert.equal(d.reason, 'holiday');
});

test('祝日の扱い: 日曜と同じ営業時間', () => {
  const b = defineBusiness({ weekly: { mon: '10:00-18:00', sun: '12:00-16:00' }, onHoliday: 'sunday' });
  assert.deepEqual(getDaySchedule(b, '2026-01-12').periods, [{ start: 720, end: 960 }]);
});

test('定休日が祝日なら営業し、翌日休み', () => {
  const b = defineBusiness({
    weekly: { mon: '10:00-18:00', tue: '10:00-18:00', wed: '10:00-18:00' },
    closedDays: ['mon'],
    closedDayOnHoliday: 'next-day',
  });
  // 2026-01-12（月・成人の日）は営業、翌 13日（火）が休み
  assert.equal(getDaySchedule(b, '2026-01-12').open, true);
  const tue = getDaySchedule(b, '2026-01-13');
  assert.equal(tue.open, false);
  assert.equal(tue.reason, 'closedDayShifted');
  assert.equal(getDaySchedule(b, '2026-01-14').open, true);
});

test('連休をまたぐ振替定休（2026年9月のシルバーウィーク）', () => {
  const b = defineBusiness({
    weekly: { mon: '10:00-18:00', tue: '10:00-18:00', wed: '10:00-18:00', thu: '10:00-18:00' },
    closedDays: ['mon'],
    closedDayOnHoliday: 'next-day',
  });
  // 9/21（月・敬老の日）〜9/23（水・秋分の日）が連休 → 9/24（木）が休み
  assert.equal(getDaySchedule(b, '2026-09-21').open, true);
  assert.equal(getDaySchedule(b, '2026-09-24').reason, 'closedDayShifted');
});

test('現在の営業状況', () => {
  assert.equal(getStatus(cafe, jst('2026-12-01T12:00:00')).open, true);
  const before = getStatus(cafe, jst('2026-12-01T08:00:00'));
  assert.equal(before.open, false);
  assert.equal(before.laterToday, true);
  const closed = getStatus(cafe, jst('2026-12-02T12:00:00'));
  assert.equal(closed.open, false);
  assert.equal(closed.next.date, '2026-12-03');
});

test('タイムゾーンが違う環境でも日本時間で判定する', () => {
  // UTC 2026-12-01 23:30 = JST 12/2 8:30（水曜・定休日）
  const s = getStatus(cafe, new Date('2026-12-01T23:30:00Z'));
  assert.equal(s.now.date, '2026-12-02');
  assert.equal(s.today.reason, 'closedDay');
});

test('深夜営業（日付をまたぐ）', () => {
  const bar = defineBusiness({ weekly: { fri: '18:00-26:00' } });
  const s = getStatus(bar, jst('2026-12-05T01:30:00'));
  assert.equal(s.open, true);
  assert.equal(s.current.date, '2026-12-04');
  assert.equal(s.current.minutesLeft, 30);
  assert.equal(getStatus(bar, jst('2026-12-05T02:00:00')).open, false);
});

test('月の営業カレンダー', () => {
  const days = getMonthSchedule(cafe, 2026, 12);
  assert.equal(days.length, 31);
  assert.equal(days.filter((d) => !d.open).length, 5 + 1 + 2); // 水曜×5、第3火曜、12/29・12/31（12/30 は水曜）
});

test('設定ミスはわかりやすいエラーにする', () => {
  assert.throws(() => defineBusiness({ weekly: { monday: '10:00-18:00' } }), /weekly のキー/);
  assert.throws(() => defineBusiness({ closedDays: ['3rd-tuesday'] }), /定休日の指定/);
  assert.throws(() => defineBusiness({ weekly: { mon: ['10:00-15:00', '14:00-18:00'] } }), /重なって/);
  assert.throws(() => getDaySchedule({}, '2026-12-01'), /defineBusiness/);
});

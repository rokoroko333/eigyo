// 祝日まわりの境目のケース：振替休日・国民の休日・春分／秋分の日の予測値と、
// 定休日がそれらに当たったときの振替定休
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defineBusiness, getDaySchedule, getStatus, describeStatus, getHolidays, getHolidayName, toJsonLd,
} from '../src/index.js';

const jst = (s) => new Date(`${s}+09:00`);
const ALL = Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => [d, '10:00-18:00']));
const reasons = (b, dates) => dates.map((d) => getDaySchedule(b, d).reason);
const named = (year, re) => getHolidays(year).filter((h) => re.test(h.name)).map((h) => `${h.date} ${h.name}`);

// ---- 祝日の計算 ----------------------------------------------------------

test('振替休日：日曜の祝日の翌日。連休中なら祝日でない最初の日', () => {
  assert.equal(getHolidayName('2026-05-06'), '振替休日'); // 5/3（日）憲法記念日 → 5/4・5/5 も祝日なので 5/6
  assert.equal(getHolidayName('2027-03-22'), '振替休日'); // 3/21（日）春分の日
  assert.equal(getHolidayName('2029-04-30'), '振替休日'); // 4/29（日）昭和の日
  assert.equal(getHolidayName('2029-09-24'), '振替休日'); // 9/23（日）秋分の日
  assert.equal(getHolidayName('2026-05-07'), null);
});

test('国民の休日：祝日に挟まれた平日（9月のシルバーウィーク）', () => {
  assert.deepEqual(named(2026, /敬老|国民|秋分/), ['2026-09-21 敬老の日', '2026-09-22 国民の休日', '2026-09-23 秋分の日']);
  assert.deepEqual(named(2032, /敬老|国民|秋分/), ['2032-09-20 敬老の日', '2032-09-21 国民の休日', '2032-09-22 秋分の日']);
  assert.equal(getHolidayName('2032-09-21', { locale: 'en' }), 'Citizens\' Holiday');
});

test('春分・秋分の日は内閣府の発表より後の年も計算式で求める（予測値）', () => {
  assert.deepEqual(named(2028, /春分|秋分/), ['2028-03-20 春分の日', '2028-09-22 秋分の日']);
  assert.deepEqual(named(2029, /春分|秋分/), ['2029-03-20 春分の日', '2029-09-23 秋分の日']);
  assert.deepEqual(named(2030, /春分|秋分/), ['2030-03-20 春分の日', '2030-09-23 秋分の日']);
  assert.deepEqual(named(2099, /春分|秋分/), ['2099-03-20 春分の日', '2099-09-23 秋分の日']);
});

// ---- 定休日が祝日に当たったとき -------------------------------------------

test('定休日が振替休日なら、振替休日に営業して翌日休み', () => {
  const b = defineBusiness({ weekly: ALL, closedDays: ['wed'], closedDayOnHoliday: 'next-day' });
  assert.deepEqual(reasons(b, ['2026-05-06', '2026-05-07', '2026-05-08']), ['weekly', 'closedDayShifted', 'weekly']);
});

test('定休日が国民の休日なら、続く祝日が明けた日に休む', () => {
  const b = defineBusiness({ weekly: ALL, closedDays: ['tue'], closedDayOnHoliday: 'next-day' });
  // 9/22（火・国民の休日）は営業、9/23（水・秋分の日）も祝日なので、9/24（木）が休み
  assert.deepEqual(reasons(b, ['2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25']), ['weekly', 'weekly', 'closedDayShifted', 'weekly']);
});

test('ゴールデンウィーク：月曜定休が憲法記念日なら、連休明けの木曜が休み', () => {
  const b = defineBusiness({ weekly: ALL, closedDays: ['mon'], closedDayOnHoliday: 'next-day' });
  assert.deepEqual(
    reasons(b, ['2027-05-03', '2027-05-04', '2027-05-05', '2027-05-06', '2027-05-07']),
    ['weekly', 'weekly', 'weekly', 'closedDayShifted', 'weekly'],
  );
});

test('第n曜日の定休日が祝日でも振り替える（第2月曜＝成人の日）', () => {
  const b = defineBusiness({ weekly: ALL, closedDays: ['2nd-mon'], closedDayOnHoliday: 'next-day' });
  assert.deepEqual(reasons(b, ['2027-01-11', '2027-01-12', '2027-01-18']), ['weekly', 'closedDayShifted', 'weekly']);
});

test('closedDayOnHoliday の3つの指定で、振替休日の月曜の扱いが変わる', () => {
  const days = ['2027-03-22', '2027-03-23'];
  assert.deepEqual(reasons(defineBusiness({ weekly: ALL, closedDays: ['mon'] }), days), ['closedDay', 'weekly']);
  assert.deepEqual(reasons(defineBusiness({ weekly: ALL, closedDays: ['mon'], closedDayOnHoliday: 'open' }), days), ['weekly', 'weekly']);
  assert.deepEqual(reasons(defineBusiness({ weekly: ALL, closedDays: ['mon'], closedDayOnHoliday: 'next-day' }), days), ['weekly', 'closedDayShifted']);
});

test('祝日休みの店は、定休日でない振替休日も休み', () => {
  const b = defineBusiness({ weekly: ALL, closedDays: ['mon'], onHoliday: 'closed' });
  assert.equal(getDaySchedule(b, '2026-05-06').reason, 'holiday');
  assert.equal(getDaySchedule(b, '2026-05-06').holidayName, '振替休日');
  assert.equal(getDaySchedule(b, '2026-05-07').reason, 'weekly');
});

test('振替の定休日は表示と JSON-LD にも出る', () => {
  const b = defineBusiness({ name: 'サンプル', weekly: ALL, closedDays: ['mon'], closedDayOnHoliday: 'next-day' });
  const at = jst('2027-03-23T12:00:00');
  assert.equal(describeStatus(b, at).label, '本日は振替の定休日です');
  assert.equal(describeStatus(b, at).nextLabel, '次回営業：3月24日(水) 10:00〜');
  assert.equal(describeStatus(b, at, { locale: 'en' }).label, 'Closed today (regular day off, moved from a public holiday)');
  const special = toJsonLd(b, { address: '埼玉県入間市', from: '2027-03-15', days: 14 })
    .openingHoursSpecification.filter((s) => s.validFrom);
  assert.deepEqual(special.map(({ opens, closes, validFrom }) => [validFrom, opens, closes]), [
    ['2027-03-22', '10:00', '18:00'], // 祝日の月曜（ふだんは定休日）に営業
    ['2027-03-23', '00:00', '00:00'], // 振替の定休日
  ]);
});

// ---- 開店・閉店のちょうどの時刻 --------------------------------------------

test('開店時刻ちょうどは営業中、閉店時刻ちょうどは営業終了', () => {
  const b = defineBusiness({ weekly: { mon: '10:00-18:00' } });
  const open = (t) => getStatus(b, jst(`2026-12-07T${t}:00`)).open;
  assert.deepEqual(['09:59', '10:00', '17:59', '18:00'].map(open), [false, true, true, false]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getHolidays, getHolidayName, isHoliday } from '../src/index.js';

const dates = (y) => getHolidays(y).map((h) => `${h.date} ${h.name}`);

test('2025年の祝日（内閣府の発表と一致）', () => {
  assert.deepEqual(dates(2025), [
    '2025-01-01 元日', '2025-01-13 成人の日', '2025-02-11 建国記念の日',
    '2025-02-23 天皇誕生日', '2025-02-24 振替休日', '2025-03-20 春分の日',
    '2025-04-29 昭和の日', '2025-05-03 憲法記念日', '2025-05-04 みどりの日',
    '2025-05-05 こどもの日', '2025-05-06 振替休日', '2025-07-21 海の日',
    '2025-08-11 山の日', '2025-09-15 敬老の日', '2025-09-23 秋分の日',
    '2025-10-13 スポーツの日', '2025-11-03 文化の日', '2025-11-23 勤労感謝の日',
    '2025-11-24 振替休日',
  ]);
});

test('2026年の祝日（9月の国民の休日を含む）', () => {
  assert.deepEqual(dates(2026), [
    '2026-01-01 元日', '2026-01-12 成人の日', '2026-02-11 建国記念の日',
    '2026-02-23 天皇誕生日', '2026-03-20 春分の日', '2026-04-29 昭和の日',
    '2026-05-03 憲法記念日', '2026-05-04 みどりの日', '2026-05-05 こどもの日',
    '2026-05-06 振替休日', '2026-07-20 海の日', '2026-08-11 山の日',
    '2026-09-21 敬老の日', '2026-09-22 国民の休日', '2026-09-23 秋分の日',
    '2026-10-12 スポーツの日', '2026-11-03 文化の日', '2026-11-23 勤労感謝の日',
  ]);
});

test('2020・2021年のオリンピック特例', () => {
  assert.equal(getHolidayName('2020-07-24'), 'スポーツの日');
  assert.equal(getHolidayName('2020-08-10'), '山の日');
  assert.equal(getHolidayName('2021-07-23'), 'スポーツの日');
  assert.equal(getHolidayName('2021-08-08'), '山の日');
  assert.equal(getHolidayName('2021-08-09'), '振替休日');
  assert.equal(getHolidayName('2021-10-11'), null);
});

test('春分・秋分の日', () => {
  assert.equal(getHolidayName('2027-03-21'), '春分の日');
  assert.equal(getHolidayName('2027-09-23'), '秋分の日');
  assert.equal(getHolidayName('2032-09-21'), '国民の休日');
  assert.equal(getHolidayName('2032-09-22'), '秋分の日');
});

test('祝日でない日', () => {
  assert.equal(isHoliday('2026-12-01'), false);
  assert.equal(getHolidayName('2026-12-31'), null);
});

test('対応範囲外の年はエラー', () => {
  assert.throws(() => getHolidays(2019), RangeError);
  assert.throws(() => getHolidayName('2100-01-01'), RangeError);
});

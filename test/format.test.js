import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineBusiness, describeStatus, formatClosedDays, weeklyTable, formatPeriods } from '../src/index.js';

const jst = (s) => new Date(`${s}+09:00`);

const izakaya = defineBusiness({
  weekly: {
    mon: ['11:30-14:00', '17:00-26:00'], // 定休日だが祝日は営業（翌日休み）
    tue: ['11:30-14:00', '17:00-26:00'], wed: ['11:30-14:00', '17:00-26:00'],
    thu: ['11:30-14:00', '17:00-26:00'], fri: ['11:30-14:00', '17:00-26:00'],
    sat: '17:00-26:00', sun: '17:00-23:00',
  },
  closedDays: ['mon'],
  closedDayOnHoliday: 'next-day',
  special: [{ from: '2026-12-31', to: '2027-01-02', note: '年末年始休業' }],
});

test('営業中・準備中・営業終了', () => {
  assert.equal(describeStatus(izakaya, jst('2026-12-01T12:00:00')).label, '営業中（14:00まで）');
  assert.equal(describeStatus(izakaya, jst('2026-12-01T15:00:00')).label, '準備中（17:00から）');
  assert.equal(describeStatus(izakaya, jst('2026-12-01T20:00:00')).label, '営業中（翌2:00まで）');
  assert.equal(describeStatus(izakaya, jst('2026-12-02T01:00:00')).label, '営業中（2:00まで）');
  assert.equal(describeStatus(izakaya, jst('2026-12-06T23:30:00')).label, '本日の営業は終了しました');
});

test('休業日の文言と次回営業', () => {
  const mon = describeStatus(izakaya, jst('2026-12-07T12:00:00'));
  assert.equal(mon.label, '本日は定休日です');
  assert.equal(mon.nextLabel, '次回営業：12月8日(火) 11:30〜');
  const nye = describeStatus(izakaya, jst('2026-12-31T12:00:00'));
  assert.equal(nye.label, '本日は休業（年末年始休業）です');
  assert.equal(nye.nextLabel, '次回営業：1月3日(日) 17:00〜');
});

test('26時表記も選べる', () => {
  const r = describeStatus(izakaya, jst('2026-12-01T20:00:00'), { timeStyle: 'extended' });
  assert.equal(r.label, '営業中（26:00まで）');
});

test('定休日の説明文', () => {
  assert.equal(formatClosedDays(izakaya), '月曜日（祝日の場合は翌日）');
  const b = defineBusiness({ weekly: { mon: '9:00-17:00' }, closedDays: ['2nd-mon', 'last-mon'], onHoliday: 'closed' });
  assert.equal(formatClosedDays(b), '火曜日、水曜日、木曜日、金曜日、土曜日、日曜日、第2・最終月曜日、祝日');
});

test('営業時間の表', () => {
  const t = weeklyTable(izakaya);
  assert.equal(t[0].label, '月');
  assert.equal(t[0].text, '定休日');
  assert.equal(t[1].text, '11:30〜14:00 / 17:00〜翌2:00');
  assert.equal(formatPeriods([{ start: 540, end: 1020 }]), '9:00〜17:00');
});

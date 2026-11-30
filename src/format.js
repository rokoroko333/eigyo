import { WEEKDAY_KEYS, WEEKDAY_JA, formatDateJa } from './date.js';
import { formatMinutes } from './time.js';
import { getStatus } from './business.js';

/** "10:00〜14:00 / 17:00〜翌2:00" */
export function formatPeriods(periods, { separator = ' / ', timeStyle = 'next', dash = '〜' } = {}) {
  return periods
    .map((p) => `${formatMinutes(p.start, timeStyle)}${dash}${formatMinutes(p.end, timeStyle)}`)
    .join(separator);
}

const NTH_JA = { 1: '第1', 2: '第2', 3: '第3', 4: '第4', 5: '第5', last: '最終' };

/** 定休日の説明文。例: "水曜日、第3火曜日（祝日の場合は翌日）" */
export function formatClosedDays(biz) {
  const weeklyClosed = WEEKDAY_KEYS
    .map((k, i) => (biz.weekly[k].length === 0 ? `${WEEKDAY_JA[i]}曜日` : null))
    .filter(Boolean);
  const rules = biz.closedDays.map((r) =>
    `${r.nth === null ? '' : NTH_JA[r.nth]}${WEEKDAY_JA[r.weekday]}曜日`);
  const all = [...new Set([...weeklyClosed, ...rules])];
  const parts = [];
  if (all.length) parts.push(all.join('、'));
  if (biz.onHoliday === 'closed') parts.push('祝日');
  let text = parts.join('、') || 'なし';
  if (biz.closedDays.length && biz.closedDayOnHoliday === 'next-day') text += '（祝日の場合は翌日）';
  if (biz.closedDays.length && biz.closedDayOnHoliday === 'open') text += '（祝日の場合は営業）';
  return text;
}

/** 曜日ごとの営業時間の表（サイトの「営業時間」欄用） */
export function weeklyTable(biz, { startOn = 'mon', closedLabel = '定休日', timeStyle = 'next' } = {}) {
  const start = WEEKDAY_KEYS.indexOf(startOn);
  return Array.from({ length: 7 }, (_, i) => {
    const idx = (start + i) % 7;
    const key = WEEKDAY_KEYS[idx];
    const periods = biz.weekly[key];
    const everyWeekClosed = biz.closedDays.some((r) => r.weekday === idx && r.nth === null);
    return {
      weekday: key,
      label: WEEKDAY_JA[idx],
      open: periods.length > 0 && !everyWeekClosed,
      text: periods.length && !everyWeekClosed ? formatPeriods(periods, { timeStyle }) : closedLabel,
    };
  });
}

function closedReasonJa(day) {
  switch (day.reason) {
    case 'holiday': return '祝日のため休業';
    case 'closedDay':
    case 'weeklyClosed': return '定休日';
    case 'closedDayShifted': return '振替の定休日';
    case 'special': return day.note ? `休業（${day.note}）` : '休業日';
    default: return '休業日';
  }
}

/**
 * サイトにそのまま表示できる文言。
 * @returns {{ label: string, nextLabel: string|null, status: object }}
 */
export function describeStatus(biz, at = new Date(), { timeStyle = 'next' } = {}) {
  const status = getStatus(biz, at);
  const { today, current, next } = status;
  let label;
  if (current) {
    // 前日からの深夜営業中は、今日の時刻で表示する（"翌2:00" ではなく "2:00"）
    const end = current.date === today.date ? current.period.end : current.period.end - 1440;
    label = `営業中（${formatMinutes(end, timeStyle)}まで）`;
  } else if (status.laterToday) {
    label = `準備中（${formatMinutes(next.period.start, timeStyle)}から）`;
  } else if (today.open) {
    label = '本日の営業は終了しました';
  } else {
    label = `本日は${closedReasonJa(today)}です`;
  }
  if (today.note && today.open) label += `　${today.note}`;

  let nextLabel = null;
  if (!current && next && !status.laterToday) {
    nextLabel = `次回営業：${formatDateJa(next.date)} ${formatMinutes(next.period.start, timeStyle)}〜`;
  }
  return { label, nextLabel, status };
}

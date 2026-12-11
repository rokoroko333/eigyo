import { WEEKDAY_KEYS, WEEKDAY_JA, WEEKDAY_EN, formatDateJa, parseDate, weekdayOf, addDays, formatDate } from './date.js';
import { formatMinutes } from './time.js';
import { getStatus, getDaySchedule, rulesFor } from './business.js';
import { HOLIDAY_NAMES_EN } from './holidays.js';

const LOCALES = ['ja', 'en'];

function assertLocale(locale) {
  if (!LOCALES.includes(locale)) throw new TypeError(`locale は "ja" か "en" です: ${locale}`);
}

/**
 * 時刻の表示。英語では "翌" を使わず "2:00" と書く（"extended" なら "26:00"）。
 */
function fmtTime(min, timeStyle, locale) {
  if (locale === 'en' && timeStyle === 'next' && min >= 1440) return formatMinutes(min - 1440, 'next');
  return formatMinutes(min, timeStyle);
}

/**
 * "10:00〜14:00 / 17:00〜翌2:00（L.O. 翌1:30）"
 * 英語では "10:00–14:00 / 17:00–2:00 (last order 1:30)"
 */
export function formatPeriods(periods, {
  separator = ' / ', timeStyle = 'next', locale = 'ja', dash = locale === 'en' ? '–' : '〜', lastOrder = true,
} = {}) {
  assertLocale(locale);
  return periods
    .map((p) => {
      let text = `${fmtTime(p.start, timeStyle, locale)}${dash}${fmtTime(p.end, timeStyle, locale)}`;
      if (lastOrder && p.lastOrder != null) {
        const lo = fmtTime(p.lastOrder, timeStyle, locale);
        text += locale === 'en' ? ` (last order ${lo})` : `（L.O. ${lo}）`;
      }
      return text;
    })
    .join(separator);
}

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const NTH_JA = { 1: '第1', 2: '第2', 3: '第3', 4: '第4', 5: '第5', last: '最終' };
const NTH_EN = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th', last: 'last' };
const NTH_ORDER = [1, 2, 3, 4, 5, 'last'];

function ordinalEn(n) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
  return `${n}${s}`;
}

function joinEn(list) {
  if (list.length <= 1) return list.join('');
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
}

/** 第n曜日のルールを曜日ごとにまとめる（「第2・第4火曜日」と書くため） */
function groupNth(rules) {
  const byWeekday = new Map();
  for (const r of rules) {
    if (r.nth === null || r.weekday === null) continue;
    if (!byWeekday.has(r.weekday)) byWeekday.set(r.weekday, new Set());
    byWeekday.get(r.weekday).add(r.nth);
  }
  return MON_FIRST.filter((wd) => byWeekday.has(wd))
    .map((wd) => ({ weekday: wd, nths: NTH_ORDER.filter((n) => byWeekday.get(wd).has(n)) }));
}

function dayRules(rules) {
  const days = rules.filter((r) => r.day !== null).map((r) => r.day);
  const nums = [...new Set(days.filter((d) => d !== 'last'))].sort((a, b) => a - b);
  return { nums, last: days.includes('last') };
}

/**
 * 定休日の説明文。
 * 例: "水曜日、第2・第4火曜日、毎月末日（祝日の場合は翌日）"
 * 英語: "Wednesdays, the 2nd and 4th Tuesday, the last day of each month (moved to the next day if a public holiday)"
 * date を渡すと、その日に有効な季節の定休日で作ります。
 */
export function formatClosedDays(biz, { locale = 'ja', date } = {}) {
  assertLocale(locale);
  const { weekly, closedDays } = date ? rulesFor(biz, date) : biz;
  const en = locale === 'en';
  const everyWeek = new Set(closedDays.filter((r) => r.weekday !== null && r.nth === null).map((r) => r.weekday));
  const weeklyClosed = MON_FIRST.filter((i) => weekly[WEEKDAY_KEYS[i]].length === 0 || everyWeek.has(i));
  const parts = weeklyClosed.map((i) => (en ? `${WEEKDAY_EN[i]}s` : `${WEEKDAY_JA[i]}曜日`));
  for (const g of groupNth(closedDays)) {
    if (weeklyClosed.includes(g.weekday)) continue;
    parts.push(en
      ? `the ${joinEn(g.nths.map((n) => NTH_EN[n]))} ${WEEKDAY_EN[g.weekday]}`
      : `${g.nths.map((n) => NTH_JA[n]).join('・')}${WEEKDAY_JA[g.weekday]}曜日`);
  }
  const { nums, last } = dayRules(closedDays);
  if (nums.length || last) {
    if (en) {
      const items = [...nums.map(ordinalEn), ...(last ? ['last day'] : [])];
      parts.push(`the ${joinEn(items)} of each month`);
    } else {
      parts.push(`毎月${[...nums.map((n) => `${n}日`), ...(last ? ['末日'] : [])].join('・')}`);
    }
  }
  if (biz.onHoliday === 'closed') parts.push(en ? 'public holidays' : '祝日');
  let text = parts.length ? parts.join(en ? ', ' : '、') : (en ? 'None' : 'なし');
  if (closedDays.length && biz.closedDayOnHoliday === 'next-day') {
    text += en ? ' (moved to the next day if a public holiday)' : '（祝日の場合は翌日）';
  }
  if (closedDays.length && biz.closedDayOnHoliday === 'open') {
    text += en ? ' (open on public holidays)' : '（祝日の場合は営業）';
  }
  return text;
}

/**
 * 曜日ごとの営業時間の表（サイトの「営業時間」欄用）。
 * date を渡すと、その日に有効な季節の営業時間で作ります。
 */
export function weeklyTable(biz, {
  startOn = 'mon', locale = 'ja', closedLabel = locale === 'en' ? 'Closed' : '定休日', timeStyle = 'next',
  date, lastOrder = true,
} = {}) {
  assertLocale(locale);
  const { weekly, closedDays } = date ? rulesFor(biz, date) : biz;
  const en = locale === 'en';
  const start = WEEKDAY_KEYS.indexOf(startOn);
  if (start < 0) throw new TypeError(`startOn が正しくありません: ${startOn}`);
  const groups = new Map(groupNth(closedDays).map((g) => [g.weekday, g.nths]));
  return Array.from({ length: 7 }, (_, i) => {
    const idx = (start + i) % 7;
    const key = WEEKDAY_KEYS[idx];
    const periods = weekly[key];
    const everyWeekClosed = closedDays.some((r) => r.weekday === idx && r.nth === null);
    const open = periods.length > 0 && !everyWeekClosed;
    // 第n曜日の定休は表の行に注記する（例: "第2・第4火曜日は定休日"）
    const nths = groups.get(idx);
    let note = null;
    if (open && nths) {
      note = en
        ? `${closedLabel} on the ${joinEn(nths.map((n) => NTH_EN[n]))} ${WEEKDAY_EN[idx]}`
        : `${nths.map((n) => NTH_JA[n]).join('・')}${WEEKDAY_JA[idx]}曜日は${closedLabel}`;
    }
    return {
      weekday: key,
      label: en ? WEEKDAY_EN[idx].slice(0, 3) : WEEKDAY_JA[idx],
      open,
      text: open ? formatPeriods(periods, { timeStyle, locale, lastOrder }) : closedLabel,
      note,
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

function closedLabelEn(day) {
  switch (day.reason) {
    case 'holiday': return `Closed today (${HOLIDAY_NAMES_EN[day.holidayName] ?? 'public holiday'})`;
    case 'closedDay':
    case 'weeklyClosed': return 'Closed today (regular day off)';
    case 'closedDayShifted': return 'Closed today (regular day off, moved from a public holiday)';
    case 'special': return day.noteEn ? `Closed today (${day.noteEn})` : 'Closed today';
    default: return 'Closed today';
  }
}

const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDateEn(str) {
  const { month, day } = parseDate(str);
  return `${WEEKDAY_EN[weekdayOf(str)].slice(0, 3)}, ${MONTH_EN[month - 1]} ${day}`;
}

/**
 * サイトにそのまま表示できる文言。
 * locale: "ja"（既定）| "en"
 * @returns {{ label: string, nextLabel: string|null, status: object }}
 */
export function describeStatus(biz, at = new Date(), { timeStyle = 'next', locale = 'ja' } = {}) {
  assertLocale(locale);
  const en = locale === 'en';
  const status = getStatus(biz, at);
  const { today, current, next } = status;
  // 前日からの深夜営業中は、今日の時刻で表示する（"翌2:00" ではなく "2:00"）
  const t = (min, date) => {
    const m = date !== undefined && date !== today.date ? min - 1440 : min;
    return fmtTime(m, timeStyle, locale);
  };
  let label;
  if (current) {
    const end = t(current.period.end, current.date);
    const lo = current.period.lastOrder;
    if (en) {
      label = `Open until ${end}`;
      if (lo != null) label += current.lastOrderPassed ? ' · last orders taken' : ` · last order ${t(lo, current.date)}`;
    } else {
      let detail = `${end}まで`;
      if (lo != null) detail += current.lastOrderPassed ? '・ラストオーダー終了' : `・L.O. ${t(lo, current.date)}`;
      label = `営業中（${detail}）`;
    }
  } else if (status.laterToday) {
    label = en ? `Opens at ${t(next.period.start)}` : `準備中（${t(next.period.start)}から）`;
  } else if (today.open) {
    label = en ? 'Closed for today' : '本日の営業は終了しました';
  } else {
    label = en ? closedLabelEn(today) : `本日は${closedReasonJa(today)}です`;
  }
  if (today.open) {
    if (en && today.noteEn) label += ` · ${today.noteEn}`;
    if (!en && today.note) label += `　${today.note}`;
  }

  let nextLabel = null;
  if (!current && next && !status.laterToday) {
    nextLabel = en
      ? `Next open: ${formatDateEn(next.date)}, ${t(next.period.start)}`
      : `次回営業：${formatDateJa(next.date)} ${t(next.period.start)}〜`;
  }
  return { label, nextLabel, status };
}

/**
 * 月の営業カレンダーを週ごとの行にする（サイトの「営業カレンダー」用）。
 * 前後の月の日は null。startOn: 週の始まり（既定は日曜）
 */
export function calendarWeeks(biz, year, month, { startOn = 'sun' } = {}) {
  const start = WEEKDAY_KEYS.indexOf(startOn);
  if (start < 0) throw new TypeError(`startOn が正しくありません: ${startOn}`);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`年月が正しくありません: ${year}-${month}`);
  }
  const first = formatDate(year, month, 1);
  const lead = (weekdayOf(first) - start + 7) % 7;
  const weeks = [];
  let row = Array(lead).fill(null);
  for (let d = first; parseDate(d).month === month; d = addDays(d, 1)) {
    row.push({ ...getDaySchedule(biz, d), day: parseDate(d).day });
    if (row.length === 7) { weeks.push(row); row = []; }
  }
  if (row.length) weeks.push([...row, ...Array(7 - row.length).fill(null)]);
  return weeks;
}

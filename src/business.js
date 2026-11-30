import {
  WEEKDAY_KEYS, addDays, weekdayOf, nthOfMonth, isLastOfMonth, zonedParts, parseDate, assertTimeZone,
} from './date.js';
import { holidayNameForSchedule as getHolidayName } from './holidays.js';
import { parsePeriods } from './time.js';

const NTH_RE = /^(1st|2nd|3rd|4th|5th|last)-(sun|mon|tue|wed|thu|fri|sat)$/;
const NTH_MAP = { '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, last: 'last' };

function parseClosedRule(rule) {
  if (WEEKDAY_KEYS.includes(rule)) return { weekday: WEEKDAY_KEYS.indexOf(rule), nth: null, raw: rule };
  const m = NTH_RE.exec(rule);
  if (m) return { weekday: WEEKDAY_KEYS.indexOf(m[2]), nth: NTH_MAP[m[1]], raw: rule };
  throw new TypeError(
    `定休日の指定が正しくありません（例: "wed", "3rd-tue", "last-mon"）: ${rule}`,
  );
}

function parseSpecial(entry) {
  const from = entry.date ?? entry.from;
  const to = entry.date ?? entry.to ?? from;
  if (!from) throw new TypeError('special には date か from/to を指定してください');
  parseDate(from);
  parseDate(to);
  if (to < from) throw new RangeError(`special の期間が逆です: ${from}〜${to}`);
  const closed = entry.closed === true || entry.hours == null;
  return {
    from, to, closed,
    periods: closed ? [] : parsePeriods(entry.hours),
    note: entry.note ?? null,
  };
}

const HOLIDAY_POLICIES = ['weekly', 'closed', 'sunday', 'saturday'];
const CLOSED_ON_HOLIDAY = ['closed', 'open', 'next-day'];

/** 日をまたぐ営業時間が翌日の営業時間と重なっていないか */
function assertNoOvernightOverlap(weekly) {
  WEEKDAY_KEYS.forEach((key, i) => {
    const nextKey = WEEKDAY_KEYS[(i + 1) % 7];
    const lastEnd = Math.max(0, ...weekly[key].map((p) => p.end));
    const nextStart = weekly[nextKey][0]?.start;
    if (lastEnd > 1440 && nextStart !== undefined && nextStart < lastEnd - 1440) {
      throw new RangeError(`${key} の深夜営業が ${nextKey} の営業時間と重なっています`);
    }
  });
}

/**
 * 店舗の営業情報を定義する。
 * @param {import('../index').BusinessConfig} config
 * @returns {import('../index').Business}
 */
export function defineBusiness(config = {}) {
  const weekly = {};
  for (const key of WEEKDAY_KEYS) weekly[key] = parsePeriods(config.weekly?.[key]);
  for (const key of Object.keys(config.weekly ?? {})) {
    if (!WEEKDAY_KEYS.includes(key)) throw new TypeError(`weekly のキーが正しくありません: ${key}`);
  }
  assertNoOvernightOverlap(weekly);

  const holidayError = () => new TypeError(
    `onHoliday は ${HOLIDAY_POLICIES.join(' / ')} か営業時間（例: "10:00-15:00"）を指定してください`,
  );
  let onHoliday = config.onHoliday ?? 'weekly';
  let holidayPeriods = null;
  if (Array.isArray(onHoliday) || (typeof onHoliday === 'string' && /\d/.test(onHoliday))) {
    holidayPeriods = parsePeriods(onHoliday);
    onHoliday = 'custom';
  } else if (onHoliday && typeof onHoliday === 'object') {
    if (!('hours' in onHoliday) || onHoliday.hours == null || onHoliday.hours === false) throw holidayError();
    holidayPeriods = parsePeriods(onHoliday.hours);
    onHoliday = 'custom';
  } else if (!HOLIDAY_POLICIES.includes(onHoliday)) {
    throw holidayError();
  }

  const closedOnHoliday = config.closedDayOnHoliday ?? 'closed';
  if (!CLOSED_ON_HOLIDAY.includes(closedOnHoliday)) {
    throw new TypeError(`closedDayOnHoliday は ${CLOSED_ON_HOLIDAY.join(' / ')} のいずれかです`);
  }
  if (onHoliday === 'closed' && closedOnHoliday === 'next-day') {
    throw new TypeError(
      "onHoliday: 'closed'（祝日は休み）と closedDayOnHoliday: 'next-day'（定休日が祝日なら営業して翌日休む）は同時に指定できません",
    );
  }

  const timeZone = config.timeZone ?? 'Asia/Tokyo';
  assertTimeZone(timeZone);

  return Object.freeze({
    name: config.name ?? '',
    timeZone,
    weekly: Object.freeze(weekly),
    closedDays: Object.freeze((config.closedDays ?? []).map(parseClosedRule)),
    onHoliday,
    holidayPeriods,
    closedDayOnHoliday: closedOnHoliday,
    special: Object.freeze((config.special ?? []).map(parseSpecial)),
    __eigyo: true,
  });
}

function assertBusiness(biz) {
  if (!biz || biz.__eigyo !== true) {
    throw new TypeError('defineBusiness() で作成した店舗情報を渡してください');
  }
}

function matchesClosedRule(biz, date) {
  const wd = weekdayOf(date);
  return biz.closedDays.some((r) => {
    if (r.weekday !== wd) return false;
    if (r.nth === null) return true;
    if (r.nth === 'last') return isLastOfMonth(date);
    return nthOfMonth(date) === r.nth;
  });
}

/** 祝日に当たったため営業日になった定休日か（臨時の指定がある日は除く） */
function isHolidayClosedDay(biz, date) {
  return getHolidayName(date) !== null && matchesClosedRule(biz, date) && !findSpecial(biz, date);
}

/**
 * 振替の定休日か：祝日の定休日（の連続した祝日）が明けた最初の日。
 * その日がもともと休み（定休日・営業時間のない曜日）なら振替はしない。
 */
function isShiftedClosed(biz, date) {
  if (biz.closedDayOnHoliday !== 'next-day') return false;
  let d = addDays(date, -1);
  for (let i = 0; i < 14 && getHolidayName(d); i++) {
    if (isHolidayClosedDay(biz, d)) return true;
    d = addDays(d, -1);
  }
  return false;
}

function findSpecial(biz, date) {
  // 後に書いたものを優先（期間指定の中の1日だけ上書きできるように）
  for (let i = biz.special.length - 1; i >= 0; i--) {
    const s = biz.special[i];
    if (s.from <= date && date <= s.to) return s;
  }
  return null;
}

/**
 * 指定日の営業予定を返す。
 * @returns {import('../index').DaySchedule}
 */
export function getDaySchedule(biz, date) {
  assertBusiness(biz);
  parseDate(date);
  const weekday = WEEKDAY_KEYS[weekdayOf(date)];
  const holidayName = getHolidayName(date);
  const base = { date, weekday, holidayName };
  const result = (reason, periods, note = null) => ({
    ...base,
    open: periods.length > 0,
    periods: periods.map((p) => ({ ...p })),
    reason,
    note,
  });

  const special = findSpecial(biz, date);
  if (special) return result('special', special.periods, special.note);

  const isClosedDay = matchesClosedRule(biz, date);
  if (isClosedDay && (!holidayName || biz.closedDayOnHoliday === 'closed')) {
    return result('closedDay', []);
  }
  if (!holidayName && biz.weekly[weekday].length && isShiftedClosed(biz, date)) {
    return result('closedDayShifted', []);
  }

  if (holidayName && biz.onHoliday !== 'weekly') {
    if (biz.onHoliday === 'closed') return result('holiday', []);
    if (biz.onHoliday === 'custom') return result('holiday', biz.holidayPeriods);
    // 「祝日は日曜（土曜）と同じ」：その曜日が毎週の定休日なら祝日も休み
    const idx = biz.onHoliday === 'sunday' ? 0 : 6;
    if (biz.closedDays.some((r) => r.weekday === idx && r.nth === null)) return result('holiday', []);
    return result('holiday', biz.weekly[WEEKDAY_KEYS[idx]]);
  }

  const periods = biz.weekly[weekday];
  return result(periods.length ? 'weekly' : 'weeklyClosed', periods);
}

/** 指定した年月の営業カレンダー */
export function getMonthSchedule(biz, year, month) {
  const out = [];
  let d = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
  while (parseDate(d).month === month) {
    out.push(getDaySchedule(biz, d));
    d = addDays(d, 1);
  }
  return out;
}

/** 指定日から n 日分の営業予定 */
export function getSchedules(biz, from, days) {
  return Array.from({ length: days }, (_, i) => getDaySchedule(biz, addDays(from, i)));
}

/**
 * 指定時刻（省略時は現在）の営業状況を返す。
 * @returns {import('../index').Status}
 */
export function getStatus(biz, at = new Date(), { searchDays = 31 } = {}) {
  assertBusiness(biz);
  const now = zonedParts(at, biz.timeZone);
  const today = getDaySchedule(biz, now.date);
  const yesterday = getDaySchedule(biz, addDays(now.date, -1));

  // 前日からの深夜営業（例: 18:00-26:00 の 1:00）
  let current = null;
  for (const p of yesterday.periods) {
    if (p.end > 1440 && now.minutes + 1440 < p.end) {
      current = { date: yesterday.date, period: p, minutesLeft: p.end - (now.minutes + 1440) };
    }
  }
  if (!current) {
    for (const p of today.periods) {
      if (p.start <= now.minutes && now.minutes < p.end) {
        current = { date: today.date, period: p, minutesLeft: p.end - now.minutes };
      }
    }
  }

  // 次の開店
  let next = null;
  for (const p of today.periods) {
    if (p.start > now.minutes) { next = { date: today.date, period: p }; break; }
  }
  for (let i = 1; !next && i <= searchDays; i++) {
    const s = getDaySchedule(biz, addDays(now.date, i));
    if (s.periods.length) next = { date: s.date, period: s.periods[0] };
  }

  return {
    open: current !== null,
    now,
    today,
    current,
    next,
    laterToday: next !== null && next.date === today.date,
  };
}

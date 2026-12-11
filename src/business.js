import {
  WEEKDAY_KEYS, addDays, weekdayOf, nthOfMonth, isLastOfMonth, zonedParts, parseDate, assertTimeZone,
} from './date.js';
import { holidayNameForSchedule as getHolidayName } from './holidays.js';
import { parsePeriods, applyLastOrder } from './time.js';

const NTH_RE = /^(1st|2nd|3rd|4th|5th|last)-(sun|mon|tue|wed|thu|fri|sat)$/;
const NTH_MAP = { '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, last: 'last' };
const DAY_RE = /^day-(\d{1,2}|last)$/;

function parseClosedRule(rule) {
  if (WEEKDAY_KEYS.includes(rule)) return { weekday: WEEKDAY_KEYS.indexOf(rule), nth: null, day: null, raw: rule };
  const m = NTH_RE.exec(rule);
  if (m) return { weekday: WEEKDAY_KEYS.indexOf(m[2]), nth: NTH_MAP[m[1]], day: null, raw: rule };
  const d = DAY_RE.exec(rule);
  if (d && (d[1] === 'last' || (+d[1] >= 1 && +d[1] <= 31))) {
    return { weekday: null, nth: null, day: d[1] === 'last' ? 'last' : +d[1], raw: rule };
  }
  throw new TypeError(
    `定休日の指定が正しくありません（例: "wed", "3rd-tue", "last-mon", "day-15", "day-last"）: ${rule}`,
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
    noteEn: entry.noteEn ?? null,
  };
}

const MD_RE = /^(\d{2})-(\d{2})$/;

/** 季節の期間。"07-01"（毎年）か "2027-07-01"（その年だけ） */
function parseSeasonDate(value, label) {
  const md = MD_RE.exec(String(value));
  if (md) {
    parseDate(`2000-${md[1]}-${md[2]}`); // うるう年で確かめる（02-29 を許す）
    return { annual: true, value: String(value) };
  }
  try {
    parseDate(value);
  } catch {
    throw new TypeError(`seasons の ${label} は "MM-DD"（毎年）か "YYYY-MM-DD" で指定してください: ${value}`);
  }
  return { annual: false, value: String(value) };
}

function mergeSeasonWeekly(base, input, i, lo) {
  const parsed = parseWeekly(input, `seasons[${i}].weekly`, false);
  const merged = Object.fromEntries(WEEKDAY_KEYS.map((k) => [
    k, Object.hasOwn(input, k) ? Object.freeze(lo(parsed[k])) : base[k],
  ]));
  assertNoOvernightOverlap(merged);
  return merged;
}

function parseWeekly(input, where, checkOverlap = true) {
  const weekly = {};
  for (const key of WEEKDAY_KEYS) weekly[key] = parsePeriods(input?.[key]);
  for (const key of Object.keys(input ?? {})) {
    if (!WEEKDAY_KEYS.includes(key)) throw new TypeError(`${where} のキーが正しくありません: ${key}`);
  }
  if (checkOverlap) assertNoOvernightOverlap(weekly);
  return weekly;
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
  const lastOrder = config.lastOrder ?? null;
  if (lastOrder !== null && (!Number.isInteger(lastOrder) || lastOrder <= 0 || lastOrder >= 1440)) {
    throw new TypeError('lastOrder は閉店の何分前かを 1〜1439 の整数で指定してください（例: 30）');
  }
  const lo = (periods) => applyLastOrder(periods, lastOrder);
  const loWeekly = (w) => Object.fromEntries(WEEKDAY_KEYS.map((k) => [k, Object.freeze(lo(w[k]))]));

  const weekly = loWeekly(parseWeekly(config.weekly, 'weekly'));

  const holidayError = () => new TypeError(
    `onHoliday は ${HOLIDAY_POLICIES.join(' / ')} か営業時間（例: "10:00-15:00"）を指定してください`,
  );
  let onHoliday = config.onHoliday ?? 'weekly';
  let holidayPeriods = null;
  if (Array.isArray(onHoliday) || (typeof onHoliday === 'string' && /\d/.test(onHoliday))) {
    holidayPeriods = lo(parsePeriods(onHoliday));
    onHoliday = 'custom';
  } else if (onHoliday && typeof onHoliday === 'object') {
    if (!('hours' in onHoliday) || onHoliday.hours == null || onHoliday.hours === false) throw holidayError();
    holidayPeriods = lo(parsePeriods(onHoliday.hours));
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

  const closedDays = Object.freeze((config.closedDays ?? []).map(parseClosedRule));
  const seasons = Object.freeze((config.seasons ?? []).map((entry, i) => {
    if (!entry || !entry.from || !entry.to) throw new TypeError('seasons には from と to を指定してください');
    const from = parseSeasonDate(entry.from, 'from');
    const to = parseSeasonDate(entry.to, 'to');
    if (from.annual !== to.annual) {
      throw new TypeError(`seasons の from と to は同じ形式（どちらも "MM-DD" か "YYYY-MM-DD"）にしてください: ${entry.from}〜${entry.to}`);
    }
    if (!from.annual && to.value < from.value) {
      throw new RangeError(`seasons の期間が逆です: ${entry.from}〜${entry.to}`);
    }
    return Object.freeze({
      index: i,
      annual: from.annual,
      from: from.value,
      to: to.value,
      name: entry.name ?? null,
      nameEn: entry.nameEn ?? null,
      // 書いた曜日だけ置き換える（書かなかった曜日は通常の営業時間）。季節中に休む曜日は null か closedDays で
      weekly: entry.weekly ? Object.freeze(mergeSeasonWeekly(weekly, entry.weekly, i, lo)) : null,
      closedDays: entry.closedDays ? Object.freeze(entry.closedDays.map(parseClosedRule)) : null,
    });
  }));

  // 定休日が祝日のとき営業する設定なのに、その曜日の営業時間がないと、祝日も休みのままになってしまう。
  // 0.1 の設定を壊さないよう、例外ではなく警告にする
  if (closedOnHoliday !== 'closed' && onHoliday === 'weekly' && typeof console !== 'undefined') {
    const missing = new Set();
    const check = (w, rules) => {
      for (const r of rules) {
        if (r.weekday !== null && w[WEEKDAY_KEYS[r.weekday]].length === 0) missing.add(WEEKDAY_KEYS[r.weekday]);
      }
    };
    check(weekly, closedDays);
    for (const se of seasons) check(se.weekly ?? weekly, se.closedDays ?? closedDays);
    if (missing.size) {
      console.warn(
        `[eigyo] closedDayOnHoliday: '${closedOnHoliday}' では定休日が祝日のときに営業しますが、`
        + `weekly に ${[...missing].join(', ')} の営業時間がないため、その祝日も休みになります。`
        + 'weekly にその曜日の営業時間を書いてください（表示上は定休日のままです）',
      );
    }
  }

  return Object.freeze({
    name: config.name ?? '',
    timeZone,
    weekly: Object.freeze(weekly),
    closedDays,
    onHoliday,
    holidayPeriods: holidayPeriods && Object.freeze(holidayPeriods),
    closedDayOnHoliday: closedOnHoliday,
    lastOrder,
    seasons,
    special: Object.freeze((config.special ?? []).map((sp) => {
      const parsed = parseSpecial(sp);
      return Object.freeze({ ...parsed, periods: Object.freeze(lo(parsed.periods)) });
    })),
    __eigyo: true,
  });
}

function assertBusiness(biz) {
  if (!biz || biz.__eigyo !== true) {
    throw new TypeError('defineBusiness() で作成した店舗情報を渡してください');
  }
}

function inSeason(season, date) {
  if (!season.annual) return season.from <= date && date <= season.to;
  const md = date.slice(5);
  // "〜02-28" と書いたら、うるう年の 2/29 も含める（2月末まで、の意味）
  if (md === '02-29' && season.to === '02-28' && inSeason(season, `${date.slice(0, 5)}02-28`)) return true;
  return season.from <= season.to
    ? season.from <= md && md <= season.to
    : md >= season.from || md <= season.to; // 年をまたぐ（例: 11-01〜02-28）
}

/** その日に使う季節（後に書いたものを優先） */
function findSeason(biz, date) {
  for (let i = biz.seasons.length - 1; i >= 0; i--) {
    if (inSeason(biz.seasons[i], date)) return biz.seasons[i];
  }
  return null;
}

/**
 * その日に有効な毎週の営業時間と定休日（季節を反映）。
 * @internal
 */
export function rulesFor(biz, date) {
  const season = findSeason(biz, date);
  return {
    season,
    weekly: season?.weekly ?? biz.weekly,
    closedDays: season?.closedDays ?? biz.closedDays,
  };
}

function matchRule(r, date) {
  if (r.day !== null) {
    if (r.day === 'last') return parseDate(addDays(date, 1)).day === 1;
    return parseDate(date).day === r.day;
  }
  if (r.weekday !== weekdayOf(date)) return false;
  if (r.nth === null) return true;
  if (r.nth === 'last') return isLastOfMonth(date);
  return nthOfMonth(date) === r.nth;
}

function matchesClosedRule(biz, date) {
  return rulesFor(biz, date).closedDays.some((r) => matchRule(r, date));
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
  const rules = rulesFor(biz, date);
  const season = rules.season ? { index: rules.season.index, name: rules.season.name, nameEn: rules.season.nameEn } : null;
  const base = { date, weekday, holidayName, season };
  const result = (reason, periods, note = null, noteEn = null) => ({
    ...base,
    open: periods.length > 0,
    periods: periods.map((p) => ({ ...p })),
    reason,
    note,
    noteEn,
  });

  const special = findSpecial(biz, date);
  if (special) return result('special', special.periods, special.note, special.noteEn);

  const isClosedDay = rules.closedDays.some((r) => matchRule(r, date));
  if (isClosedDay && (!holidayName || biz.closedDayOnHoliday === 'closed')) {
    return result('closedDay', []);
  }
  if (!holidayName && rules.weekly[weekday].length && isShiftedClosed(biz, date)) {
    return result('closedDayShifted', []);
  }

  if (holidayName && biz.onHoliday !== 'weekly') {
    if (biz.onHoliday === 'closed') return result('holiday', []);
    if (biz.onHoliday === 'custom') return result('holiday', biz.holidayPeriods);
    // 「祝日は日曜（土曜）と同じ」：その曜日が毎週の定休日なら祝日も休み
    const idx = biz.onHoliday === 'sunday' ? 0 : 6;
    if (rules.closedDays.some((r) => r.weekday === idx && r.nth === null)) return result('holiday', []);
    return result('holiday', rules.weekly[WEEKDAY_KEYS[idx]]);
  }

  const periods = rules.weekly[weekday];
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

  const withLo = (c, nowMin) => ({
    ...c,
    lastOrderPassed: c.period.lastOrder != null && nowMin >= c.period.lastOrder,
  });

  // 前日からの深夜営業（例: 18:00-26:00 の 1:00）
  let current = null;
  for (const p of yesterday.periods) {
    if (p.end > 1440 && now.minutes + 1440 < p.end) {
      current = withLo({ date: yesterday.date, period: p, minutesLeft: p.end - (now.minutes + 1440) }, now.minutes + 1440);
    }
  }
  if (!current) {
    for (const p of today.periods) {
      if (p.start <= now.minutes && now.minutes < p.end) {
        current = withLo({ date: today.date, period: p, minutesLeft: p.end - now.minutes }, now.minutes);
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

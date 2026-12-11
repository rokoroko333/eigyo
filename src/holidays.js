// 日本の祝日（「国民の祝日に関する法律」に基づく）。
// 対応範囲は 2020〜2099 年。春分・秋分の日は天文計算による近似式で求めた予測値で、
// 正式には前年2月の官報で確定します（確定済みは CONFIRMED_THROUGH 年まで）。将来の法改正は反映されません。

import { formatDate, weekdayOf, addDays, parseDate } from './date.js';

export const SUPPORTED_YEARS = Object.freeze({ min: 2020, max: 2099 });

/** 内閣府が祝日を発表済みの最後の年。これより後は計算による予測値（毎年2月に更新） */
export const CONFIRMED_THROUGH = 2027;

const cache = new Map();

/** 祝日の英語名 */
export const HOLIDAY_NAMES_EN = Object.freeze({
  元日: "New Year's Day",
  成人の日: 'Coming of Age Day',
  建国記念の日: 'National Foundation Day',
  天皇誕生日: "The Emperor's Birthday",
  春分の日: 'Vernal Equinox Day',
  昭和の日: 'Showa Day',
  憲法記念日: 'Constitution Memorial Day',
  みどりの日: 'Greenery Day',
  こどもの日: "Children's Day",
  海の日: 'Marine Day',
  山の日: 'Mountain Day',
  敬老の日: 'Respect for the Aged Day',
  秋分の日: 'Autumnal Equinox Day',
  スポーツの日: 'Sports Day',
  文化の日: 'Culture Day',
  勤労感謝の日: 'Labor Thanksgiving Day',
  振替休日: 'Substitute Holiday',
  国民の休日: "Citizens' Holiday",
});

function localize(name, locale) {
  if (locale === undefined || locale === 'ja') return name;
  if (locale === 'en') return HOLIDAY_NAMES_EN[name] ?? name;
  throw new TypeError(`locale は "ja" か "en" です: ${locale}`);
}

function nthMonday(year, month, n) {
  const first = weekdayOf(formatDate(year, month, 1));
  return 1 + ((8 - first) % 7) + (n - 1) * 7;
}

function equinoxDay(year, base) {
  const d = year - 1980;
  return Math.floor(base + 0.242194 * d - Math.floor(d / 4));
}

function buildYear(year) {
  /** @type {Map<string, string>} */
  const map = new Map();
  const add = (m, d, name) => map.set(formatDate(year, m, d), name);

  add(1, 1, '元日');
  add(1, nthMonday(year, 1, 2), '成人の日');
  add(2, 11, '建国記念の日');
  add(2, 23, '天皇誕生日');
  add(3, equinoxDay(year, 20.8431), '春分の日');
  add(4, 29, '昭和の日');
  add(5, 3, '憲法記念日');
  add(5, 4, 'みどりの日');
  add(5, 5, 'こどもの日');

  // 東京オリンピック・パラリンピック特措法による 2020・2021 年の移動
  if (year === 2020) {
    add(7, 23, '海の日');
    add(7, 24, 'スポーツの日');
    add(8, 10, '山の日');
  } else if (year === 2021) {
    add(7, 22, '海の日');
    add(7, 23, 'スポーツの日');
    add(8, 8, '山の日');
  } else {
    add(7, nthMonday(year, 7, 3), '海の日');
    add(8, 11, '山の日');
    add(10, nthMonday(year, 10, 2), 'スポーツの日');
  }

  add(9, nthMonday(year, 9, 3), '敬老の日');
  add(9, equinoxDay(year, 23.2488), '秋分の日');
  add(11, 3, '文化の日');
  add(11, 23, '勤労感謝の日');

  // 「国民の祝日」だけの集合（法第3条第2項・第3項はこれを基準にする）
  const national = new Set(map.keys());

  // 国民の休日（法第3条第3項）：前日と翌日が「国民の祝日」である、「国民の祝日」でない日
  for (const date of national) {
    const next = addDays(date, 1);
    if (!national.has(next) && national.has(addDays(date, 2))) {
      map.set(next, '国民の休日');
    }
  }

  // 振替休日（法第3条第2項）：「国民の祝日」が日曜なら、その後の最も近い「国民の祝日」でない日
  for (const date of national) {
    if (weekdayOf(date) !== 0) continue;
    let d = addDays(date, 1);
    while (national.has(d)) d = addDays(d, 1);
    if (parseDate(d).year === year) map.set(d, '振替休日');
  }

  return new Map([...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
}

function assertYear(year) {
  if (!Number.isInteger(year) || year < SUPPORTED_YEARS.min || year > SUPPORTED_YEARS.max) {
    throw new RangeError(
      `祝日の計算は ${SUPPORTED_YEARS.min}〜${SUPPORTED_YEARS.max} 年に対応しています: ${year}`,
    );
  }
}

/** その年の祝日一覧（日付順）: [{ date, name }] */
export function getHolidays(year, { locale } = {}) {
  assertYear(year);
  if (!cache.has(year)) cache.set(year, buildYear(year));
  return [...cache.get(year)].map(([date, name]) => ({ date, name: localize(name, locale) }));
}

/** 祝日名を返す。祝日でなければ null。対応範囲外の年は RangeError */
export function getHolidayName(date, { locale } = {}) {
  const { year } = parseDate(date);
  assertYear(year);
  if (!cache.has(year)) cache.set(year, buildYear(year));
  const name = cache.get(year).get(date);
  return name === undefined ? null : localize(name, locale);
}

let warnedOutOfRange = false;

/**
 * 営業判定用。対応範囲外の年は「祝日なし」として扱い、例外にしない（警告は1回だけ）。
 * @internal
 */
export function holidayNameForSchedule(date) {
  const { year } = parseDate(date);
  if (year < SUPPORTED_YEARS.min || year > SUPPORTED_YEARS.max) {
    if (!warnedOutOfRange && typeof console !== 'undefined') {
      warnedOutOfRange = true;
      console.warn(
        `[eigyo] ${SUPPORTED_YEARS.min}〜${SUPPORTED_YEARS.max} 年以外の日付は祝日なしとして扱います: ${date}`,
      );
    }
    return null;
  }
  return getHolidayName(date);
}

export function isHoliday(date) {
  return getHolidayName(date) !== null;
}
